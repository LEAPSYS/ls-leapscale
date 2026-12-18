import { app, shell, BrowserWindow, ipcMain } from 'electron';
import { join } from 'path';
import { electronApp, optimizer, is } from '@electron-toolkit/utils';
import icon from '../../resources/icon.png?asset';
import { SerialPort } from 'serialport';
import { ReadlineParser } from 'serialport';
import ingredientsData from '../../resources/ingredients.json';
import { machineId } from 'node-machine-id';
import { existsSync } from 'fs';
import dotenv from 'dotenv';
import { autoUpdater } from 'electron-updater';
import { getDeviceInfo, getLicenseStatus, getTenants, pollActivationStatus, requestActivation, resolveMachineId, startPeriodicVerification, stopPeriodicVerification } from './licenseService.js';

const packagedEnvPath = join(app.getAppPath(), '.env');
if (existsSync(packagedEnvPath)) {
    dotenv.config({ path: packagedEnvPath });
} else {
    dotenv.config();
}
const systemEnvPath = '/etc/ls-leapscale/config.env';
if (existsSync(systemEnvPath)) {
    dotenv.config({ path: systemEnvPath, override: true });
}

let mainWindow;
let port;
let parser;
let isClosing = false;
let lastWeights = [];

const STABLE_COUNT = 5;
const STABLE_RANGE = 0.002;

const fs = require('fs/promises');
const path = require('path');

function createWindow() {
    const isFullscreen = false;

    mainWindow = new BrowserWindow({
        width: 1280,
        height: 720,
        show: false,
        fullscreen: isFullscreen,
        frame: !isFullscreen,
        resizable: isFullscreen,
        movable: !isFullscreen,
        minimizable: !isFullscreen,
        maximizable: !isFullscreen,
        closable: !isFullscreen,
        fullscreenable: isFullscreen,
        autoHideMenuBar: isFullscreen,
        skipTaskbar: isFullscreen,
        ...(process.platform === 'linux' ? { icon } : {}),
        webPreferences: {
            preload: join(__dirname, '../preload/preload.js'),
            sandbox: false,
            contextIsolation: true
        }
    });

    mainWindow.on('ready-to-show', () => {
        mainWindow.show();
        if (isFullscreen) {
            mainWindow.setFullScreen(true);
        }
    });

    startPeriodicVerification((status) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('license-status-changed', status);
        }
    });

    mainWindow.webContents.setWindowOpenHandler((details) => {
        shell.openExternal(details.url);
        return { action: 'deny' };
    });

    if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
        mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']);
    } else {
        mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
    }
}

async function closePort() {
    return new Promise((resolve) => {
        if (!port || !port.isOpen) {
            return resolve();
        }
        console.log('Closing serial port...');
        parser?.removeAllListeners();
        port.close((err) => {
            if (err) {
                console.error('Error closing port:', err.message);
            } else {
                console.log('Serial port closed successfully');
            }
            resolve();
        });
    });
}

function extractWeight(data) {
    const match = data.match(/([\d.]+)/);
    if (!match) return null;
    return parseFloat(match[1]);
}

function checkStableWeight(weight) {
    lastWeights.push(weight);
    if (lastWeights.length > STABLE_COUNT) {
        lastWeights.shift();
    }
    if (lastWeights.length === STABLE_COUNT) {
        const max = Math.max(...lastWeights);
        const min = Math.min(...lastWeights);
        if (max - min <= STABLE_RANGE) {
            const stableWeight = weight;
            mainWindow.webContents.send('stable-weight', stableWeight);
            lastWeights = [];
        }
    }
    if (weight > 0) {
        mainWindow.webContents.send('manging-status', { status: 'running', weight: weight });
    }
}

// AUTO-UPDATER
let updateTimer = null;

function setupAutoUpdater() {
    if (!app.isPackaged) {
        return;
    }
    const appEnv = (process.env.VITE_APP_ENV || import.meta.env.VITE_APP_ENV || 'prd').toLowerCase();
    const isUat = appEnv === 'uat' || app.getVersion().includes('-uat');
    autoUpdater.channel = isUat ? 'uat' : 'latest';
    autoUpdater.allowPrerelease = isUat;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('error', (err) => {
        console.warn('Auto-updater error:', err?.message || err);
    });

    autoUpdater.on('update-downloaded', async (info) => {
        console.log('Update downloaded, restarting to install:', info?.version);
        stopPeriodicVerification();
        await closePort();
        setImmediate(() => autoUpdater.quitAndInstall(true, true));
    });

    const check = () => {
        autoUpdater.checkForUpdates().catch((err) => {
            console.warn('Auto-update check failed:', err?.message || err);
        });
    };

    check();
    updateTimer = setInterval(check, 6 * 60 * 60 * 1000);
}

// APP EVENTS
app.whenReady().then(() => {
    electronApp.setAppUserModelId('com.ls.leapscale');
    app.on('browser-window-created', (_, window) => {
        optimizer.watchWindowShortcuts(window);
    });
    createWindow();
    setupAutoUpdater();
    app.on('activate', function () {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', async () => {
    await closePort();
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('before-quit', async (event) => {
    if (isClosing) {
        return;
    }
    event.preventDefault();
    isClosing = true;
    stopPeriodicVerification();
    if (updateTimer) {
        clearInterval(updateTimer);
        updateTimer = null;
    }
    await closePort();
    setTimeout(() => app.quit(), 500);
});

//locally load JSON file
ipcMain.handle('load-items', async () => {
    try {
        return ingredientsData;
    } catch (error) {
        console.error('Local JSON load error:', error);
        return { error: 'Failed to load local items' };
    }
});

// IPC EVENTS

ipcMain.handle('disconnect-port', async () => {
    if (port && port.isOpen) {
        await closePort();
        mainWindow.webContents.send('port-status', 'disconnected');
    }
});

ipcMain.handle('save-file', async (event, fileName, content) => {
    const dir = app.getPath('userData');
    const fullPath = path.join(dir, fileName);
    try {
        await fs.writeFile(fullPath, content, 'utf-8');
        console.log(fullPath);
        return { success: true, path: fullPath };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

ipcMain.handle('read-file', async (event, fileName) => {
    const dir = app.getPath('userData');
    const fullPath = path.join(dir, fileName);
    try {
        const content = await fs.readFile(fullPath, 'utf-8');
        return { success: true, data: content };
    } catch (err) {
        return { success: false, error: err.message };
    }
});

ipcMain.handle('list-ports', async () => {
    const ports = await SerialPort.list();
    return ports.map((p) => p.path);
});

ipcMain.handle('quit-app', () => {
    app.quit();
});

ipcMain.handle('get-machine-id', async () => {
    return await resolveMachineId();
});

ipcMain.handle('license:get-device-info', async () => {
    return await getDeviceInfo();
});

ipcMain.handle('license:get-status', async () => {
    return await getLicenseStatus();
});

ipcMain.handle('license:request-activation', async () => {
    return await requestActivation();
});

ipcMain.handle('license:poll-status', async () => {
    return await pollActivationStatus();
});

ipcMain.handle('license:get-tenants', async () => {
    return await getTenants();
});

ipcMain.handle('connect-port', async (event, portPath) => {
    if (port && port.isOpen) {
        await closePort();
    }

    port = new SerialPort({
        path: portPath,
        baudRate: 9600,
        dataBits: 8,
        stopBits: 1,
        parity: 'none',
        autoOpen: false,
        lock: false
    });

    await new Promise((r) => setTimeout(r, 800));
    return new Promise((resolve, reject) => {
        port.open((err) => {
            if (err) {
                console.error('Open error', err.message);
                return reject(err.message);
            }
        });

        port.on('open', () => {
            mainWindow.webContents.send('port-status', 'connected');
        });
        port.on('close', () => {
            mainWindow.webContents.send('port-status', 'disconnected');
        });
        parser = port.pipe(new ReadlineParser({ delimiter: '\r\n' }));
        parser.on('data', (data) => {
            const weight = extractWeight(data);
            if (!weight) return;
            mainWindow.webContents.send('live-weight', weight);
            checkStableWeight(weight);
        });
        return resolve(true);
    });
});

// PROCESS EVENTS

process.on('SIGINT', async () => {
    await closePort();
    process.exit();
});

process.on('uncaughtException', async (err) => {
    console.error(err);
    await closePort();
    process.exit(1);
});

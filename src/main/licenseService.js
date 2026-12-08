import crypto from 'crypto';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import axios from 'axios';
import { app } from 'electron';
import { machineId as getMachineId } from 'node-machine-id';

const PRODUCT_CODE = 'hmi-scale';
const ED25519_PUBLIC_KEY_BASE64 =
    'MCowBQYDK2VwAyEAnEaiVwrhGa0R+Z8r3f432wvmITLdlpKxl8fVl+53pfg=';

let cachedMachineId = null;
let verifyTimer = null;

function getBaseUrl() {
    const raw =
        process.env.BASE_URL ||
        process.env.VITE_BASE_URL ||
        import.meta.env.VITE_BASE_URL ||
        '';
    return raw.replace(/\/+$/, '');
}

function getLicenseFilePath() {
    return path.join(app.getPath('userData'), 'license.key');
}

function formatArkMachineId(rawId) {
    const hash = crypto
        .createHash('sha256')
        .update(String(rawId).trim(), 'utf8')
        .digest('hex')
        .slice(0, 16)
        .toUpperCase();
    return `ARK-${hash.slice(0, 4)}-${hash.slice(4, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}`;
}

export async function resolveMachineId() {
    if (!cachedMachineId) {
        const raw = await getMachineId(true);
        cachedMachineId = formatArkMachineId(raw);
    }
    return cachedMachineId;
}

export async function getDeviceInfo() {
    const machineId = await resolveMachineId();
    return {
        machineId,
        productCode: PRODUCT_CODE,
        hostname: os.hostname(),
        osName: `${os.type()} ${os.release()} (${os.arch()})`,
        appVersion: app.getVersion()
    };
}

function unactivatedStatus(reason, machineId = null) {
    return {
        valid: false,
        revoked: false,
        reason,
        machineId,
        productCode: PRODUCT_CODE
    };
}

function todayIsoLocal() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function validateToken(token, machineId) {
    if (!token || !token.trim()) {
        return unactivatedStatus('No activation key provided', machineId);
    }
    const parts = token.trim().split('.');
    if (parts.length !== 2) {
        return unactivatedStatus('Malformed activation key format', machineId);
    }

    try {
        const payloadBytes = Buffer.from(parts[0], 'base64url');
        const sigBytes = Buffer.from(parts[1], 'base64url');

        const publicKey = crypto.createPublicKey({
            key: Buffer.from(ED25519_PUBLIC_KEY_BASE64, 'base64'),
            format: 'der',
            type: 'spki'
        });

        const sigOk = crypto.verify(null, payloadBytes, publicKey, sigBytes);
        if (!sigOk) {
            return unactivatedStatus('Invalid license signature', machineId);
        }

        const payload = JSON.parse(payloadBytes.toString('utf8'));
        if (payload.machineId !== machineId) {
            return unactivatedStatus(
                `License is bound to another machine (${payload.machineId})`,
                machineId
            );
        }
        if (payload.productCode && payload.productCode !== PRODUCT_CODE) {
            return unactivatedStatus(
                `License is for a different product (${payload.productCode})`,
                machineId
            );
        }
        if (payload.expiresAt && String(payload.expiresAt).trim()) {
            const expiry = String(payload.expiresAt).trim();
            if (todayIsoLocal() > expiry) {
                return unactivatedStatus(`License expired on ${expiry}`, machineId);
            }
        }

        return {
            valid: true,
            revoked: false,
            reason: 'Active',
            machineId,
            customer: payload.customer,
            productCode: payload.productCode || PRODUCT_CODE,
            issuedAt: payload.issuedAt,
            expiresAt: payload.expiresAt || null
        };
    } catch (err) {
        return unactivatedStatus(`Failed to verify license key: ${err.message}`, machineId);
    }
}

async function readLocalLicenseKey() {
    try {
        const content = await fs.readFile(getLicenseFilePath(), 'utf8');
        return content.trim() || null;
    } catch {
        return null;
    }
}

async function saveLocalLicenseKey(key) {
    await fs.writeFile(getLicenseFilePath(), key.trim(), 'utf8');
}

async function deleteLocalLicenseKey() {
    try {
        await fs.unlink(getLicenseFilePath());
    } catch {
        // Ignore if missing
    }
}

export async function verifyOnline(localToken = null) {
    const device = await getDeviceInfo();
    const token = localToken || (await readLocalLicenseKey());
    if (!token) {
        return unactivatedStatus('Not activated', device.machineId);
    }

    const localStatus = validateToken(token, device.machineId);
    const baseUrl = getBaseUrl();
    if (!baseUrl) {
        return localStatus;
    }

    try {
        const res = await axios.post(
            `${baseUrl}/license/api/v1/licenses/verify`,
            {
                machineId: device.machineId,
                productCode: PRODUCT_CODE,
                activationKey: token
            },
            { timeout: 10000 }
        );
        const data = res.data || {};
        if (data.valid === false) {
            await deleteLocalLicenseKey();
            return {
                valid: false,
                revoked: Boolean(data.revoked),
                reason: data.reason || 'License invalidated by server',
                machineId: device.machineId,
                productCode: PRODUCT_CODE
            };
        }
        if (data.activationKey && data.activationKey.trim() !== token.trim()) {
            const renewedStatus = validateToken(data.activationKey, device.machineId);
            if (renewedStatus.valid) {
                await saveLocalLicenseKey(data.activationKey);
                return renewedStatus;
            }
        }
        return localStatus;
    } catch (err) {
        // Offline grace if server is unreachable and local signature is valid
        console.warn('Online license verification skipped (unreachable):', err.message);
        return localStatus;
    }
}

export async function getLicenseStatus() {
    const device = await getDeviceInfo();
    const token = await readLocalLicenseKey();
    if (!token) {
        return unactivatedStatus('Device is not activated', device.machineId);
    }
    const localStatus = validateToken(token, device.machineId);
    if (!localStatus.valid) {
        await deleteLocalLicenseKey();
        return localStatus;
    }
    return await verifyOnline(token);
}

export async function requestActivation() {
    const device = await getDeviceInfo();
    const baseUrl = getBaseUrl();
    if (!baseUrl) {
        throw new Error('BASE_URL is not configured');
    }

    const res = await axios.post(
        `${baseUrl}/license/api/v1/licenses/request-activation`,
        device,
        { timeout: 15000 }
    );
    const data = res.data || {};

    if (data.status === 'APPROVED' && data.activationKey) {
        const status = validateToken(data.activationKey, device.machineId);
        if (!status.valid) {
            return { status: 'ERROR', reason: status.reason, ...device };
        }
        await saveLocalLicenseKey(data.activationKey);
        return { status: 'APPROVED', licenseStatus: status, ...device };
    }

    return {
        status: data.status || 'PENDING',
        requestId: data.requestId,
        requestCode: data.requestCode,
        ...device
    };
}

export async function pollActivationStatus() {
    const device = await getDeviceInfo();
    const baseUrl = getBaseUrl();
    if (!baseUrl) {
        throw new Error('BASE_URL is not configured');
    }

    const res = await axios.get(
        `${baseUrl}/license/api/v1/licenses/request-activation/${encodeURIComponent(device.machineId)}`,
        {
            params: { productCode: PRODUCT_CODE },
            timeout: 10000
        }
    );
    const data = res.data || {};

    if (data.status === 'APPROVED' && data.activationKey) {
        const status = validateToken(data.activationKey, device.machineId);
        if (!status.valid) {
            return { status: 'ERROR', reason: status.reason, ...device };
        }
        await saveLocalLicenseKey(data.activationKey);
        return { status: 'APPROVED', licenseStatus: status, ...device };
    }

    return {
        ...data,
        machineId: device.machineId,
        productCode: PRODUCT_CODE
    };
}

export async function getTenants() {
    const device = await getDeviceInfo();
    const baseUrl = getBaseUrl();
    if (!baseUrl) {
        throw new Error('BASE_URL is not configured');
    }

    const res = await axios.get(`${baseUrl}/license/api/v1/licenses/tenants`, {
        params: {
            machineId: device.machineId,
            productCode: PRODUCT_CODE
        },
        timeout: 10000
    });
    return res.data || { valid: false, tenants: [] };
}

export function startPeriodicVerification(onInvalidated) {
    if (verifyTimer) {
        clearInterval(verifyTimer);
    }
    const intervalMs = Number(process.env.LICENSE_VERIFY_INTERVAL_MS) || 30 * 60 * 1000;
    verifyTimer = setInterval(async () => {
        const token = await readLocalLicenseKey();
        if (!token) return;
        const status = await verifyOnline(token);
        if (!status.valid && typeof onInvalidated === 'function') {
            onInvalidated(status);
        }
    }, intervalMs);
}

export function stopPeriodicVerification() {
    if (verifyTimer) {
        clearInterval(verifyTimer);
        verifyTimer = null;
    }
}

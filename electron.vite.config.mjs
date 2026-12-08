import { readFileSync } from 'fs';
import { resolve } from 'path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';

const { version } = JSON.parse(readFileSync(resolve('package.json'), 'utf-8'));

export default defineConfig({
    main: {},
    preload: {},
    renderer: {
        define: {
            'import.meta.env.VITE_APP_VERSION': JSON.stringify(version)
        },
        resolve: {
            alias: {
                '@renderer': resolve('src/renderer/src')
            }
        },
        plugins: [react()]
    }
});

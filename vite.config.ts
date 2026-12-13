import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const apiProxy = { '/api': { target: 'http://127.0.0.1:3000', changeOrigin: true, secure: false }, '/ws': { target: 'ws://127.0.0.1:3000', ws: true } };
export default defineConfig({ plugins: [react()], server: { host: '0.0.0.0', proxy: apiProxy }, preview: { host: '0.0.0.0', proxy: apiProxy } });

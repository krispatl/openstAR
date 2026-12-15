import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// HTTPS=1 npm run dev:viewer → https on the LAN so a phone can open the camera.
const https = process.env.HTTPS === '1';
const api = process.env.TETHER_SERVER ?? 'http://localhost:8787';

export default defineConfig({
  base: './',
  plugins: https ? [basicSsl()] : [],
  server: {
    host: true,
    port: 5173,
    proxy: { '/p': { target: api, changeOrigin: true, secure: false }, '/api': { target: api, changeOrigin: true, secure: false } },
  },
  // _tether/ keeps the viewer's own files apart from project assets/ in a static export
  build: { target: 'es2022', chunkSizeWarningLimit: 3000, assetsDir: '_tether' },
});

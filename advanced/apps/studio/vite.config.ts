import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const api = process.env.TETHER_SERVER ?? 'http://localhost:8787';

// Built into apps/studio/dist and served by the Tether server at /studio/.
// In dev (npm run dev) it proxies the API to the server so everything is same-origin.
export default defineConfig({
  base: '/studio/',
  plugins: [react()],
  server: {
    port: 5174,
    proxy: {
      '/api': { target: api, changeOrigin: false },
      '/p': { target: api, changeOrigin: false },
      '/v': { target: api, changeOrigin: false },
    },
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 3000 },
});

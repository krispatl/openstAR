import { defineConfig } from 'vite';

// Library build for use outside the monorepo (plain ESM, three as a peer).
export default defineConfig({
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'tether' },
    rollupOptions: { external: [/^three(\/.*)?$/] },
    target: 'es2022',
    sourcemap: true,
  },
});

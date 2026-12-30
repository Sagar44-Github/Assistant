import { defineConfig } from 'vite';

// A plain static page: it can lie on any free host, also in a subfolder.
export default defineConfig({
  base: './',
  build: { target: 'es2023', assetsInlineLimit: 0, chunkSizeWarningLimit: 1200 },
  server: { port: 4700, strictPort: true },
  preview: { port: 4701, strictPort: true },
});

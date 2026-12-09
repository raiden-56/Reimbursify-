import { fileURLToPath } from 'node:url';
import { copyFile } from 'node:fs/promises';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** GitHub Pages has no SPA fallback: serving index.html as 404.html lets deep links load the app. */
const spaFallback = (): Plugin => ({
  name: 'spa-404-fallback',
  apply: 'build',
  async writeBundle(options) {
    await copyFile(`${options.dir}/index.html`, `${options.dir}/404.html`);
  },
});

// `vite build --mode demo` builds the static demo for GitHub Pages (see .env.demo and src/demo).
export default defineConfig(({ mode }) => ({
  base: mode === 'demo' ? (process.env.PAGES_BASE ?? '/Reimbursify-/') : '/',
  plugins: [react(), ...(mode === 'demo' ? [spaFallback()] : [])],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 5280,
    strictPort: true,
    proxy: { '/api': { target: 'http://localhost:4100', changeOrigin: false } },
  },
  preview: { port: 5280, proxy: { '/api': { target: 'http://localhost:4100' } } },
  build: {
    sourcemap: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          mui: ['@mui/material', '@emotion/react', '@emotion/styled'],
          charts: ['recharts'],
          state: ['@reduxjs/toolkit', 'react-redux'],
        },
      },
    },
  },
}));

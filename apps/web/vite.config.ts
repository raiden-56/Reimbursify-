import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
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
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

const apiTarget = process.env.API_TARGET || 'http://127.0.0.1:8791';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        'probelm-set': path.resolve(__dirname, 'probelm-set.html'),
        'acm-groupwork': path.resolve(__dirname, 'acm-groupwork.html'),
        archive: path.resolve(__dirname, 'archive.html'),
        'virtual-contest': path.resolve(__dirname, 'virtual-contest.html'),
        admin: path.resolve(__dirname, 'admin.html'),
      },
    },
  },
});

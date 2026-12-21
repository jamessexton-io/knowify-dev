import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '::',
    port: 5173,
    allowedHosts: ['.proxy.googlers.com', '.c.googlers.com', 'localhost'],
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '::',
    port: 5173,
    allowedHosts: ['.proxy.googlers.com', '.c.googlers.com', 'localhost'],
  },
});

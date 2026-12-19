import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api/memory': {
        target: 'http://127.0.0.1:8765',
        changeOrigin: false,
      },
      '/api': {
        target: 'http://127.0.0.1:8765',
        changeOrigin: true,
      },
      '/mcp': {
        target: 'http://127.0.0.1:8765',
        changeOrigin: true,
      },
    },
  },
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Development mode:
// - Vite frontend runs on http://localhost:5173
// - Express backend runs on http://localhost:3000
// - /api/* is proxied from Vite to Express
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist',
    sourcemap: false
  }
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    open: false,
    proxy: {
      '/api/jpl': {
        target: 'https://ssd-api.jpl.nasa.gov',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/jpl/, ''),
      },
      '/api/sdo': {
        target: 'https://sdo.gsfc.nasa.gov/assets/img/latest',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/sdo/, ''),
      },
    },
  },
});

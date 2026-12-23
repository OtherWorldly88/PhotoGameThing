import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const SERVER_PORT = Number(process.env.BCD_PORT ?? 3001);

export default defineConfig({
  root: 'client',
  publicDir: 'public',
  plugins: [react()],
  server: {
    port: 5173,
    host: true, // reachable from other devices on your home network
    proxy: {
      '/socket.io': { target: `http://localhost:${SERVER_PORT}`, ws: true },
      '/where': { target: `http://localhost:${SERVER_PORT}` },
      '/img': { target: `http://localhost:${SERVER_PORT}` },
      '/upload': { target: `http://localhost:${SERVER_PORT}` },
    },
  },
  build: {
    outDir: '../dist/client',
    emptyOutDir: true,
    rollupOptions: { input: ['client/index.html', 'client/code.html', 'client/stratehoe.html'] }, // the house party, Crack the Code and Stratehoe
  },
});

import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Read VITE_* vars from the single .env at the repo root (none are used right now).
  envDir: fileURLToPath(new URL('../..', import.meta.url)),
  server: {
    port: 5173,
    strictPort: true,
    // Same origin as in production, where the API serves the web app
    proxy: { '/api': `http://localhost:${process.env.API_PORT ?? 3001}` },
  },
});

import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const toPort = (v: string | undefined, fallback: number) => (v && /^\d+$/.test(v) ? Number(v) : fallback);

// Client + vendor portal — separate build so external users never download internal screens (ADR-004).
export default defineConfig(({ mode }) => {
  // .env, .env.[mode] and the shell (the shell wins). Only VITE_* reach the browser; the rest here is dev-server / build only.
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [react(), tailwindcss()],
    // /api → the Node backend, exactly like Nginx on the EC2 server (same origin: simple cookies, no CORS).
    server: { port: toPort(env.DEV_PORT, 5174), proxy: { '/api': { target: env.API_TARGET || 'http://localhost:4000', changeOrigin: false } } },
    preview: { port: toPort(env.PREVIEW_PORT, 4174) },
    // Source maps off for public hosting (don't ship source); opt in with SOURCEMAP=true.
    build: { target: 'es2022', sourcemap: env.SOURCEMAP === 'true', assetsInlineLimit: 0 },
  };
});

import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// In dev, /api goes to `wrangler dev` (npm run worker) on port 8787.
export default defineConfig({
  plugins: [preact()],
  server: { proxy: { '/api': 'http://localhost:8787' } },
});

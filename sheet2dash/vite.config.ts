import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Main web app. Cloudflare Pages serves `dist/`; `functions/` holds the API.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  worker: { format: 'es' },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
  server: {
    // `npm run dev` proxies the API to `wrangler pages dev` running on 8788.
    proxy: { '/api': 'http://127.0.0.1:8788' },
  },
});

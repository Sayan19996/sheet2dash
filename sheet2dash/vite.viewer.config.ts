import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Offline dashboard viewer. Built as ONE self-contained IIFE + CSS, then
// embedded into the Pages Function bundle (scripts/embed-viewer.mjs) so it is
// only ever handed out to buyers holding a valid download token.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: 'build-viewer',
    emptyOutDir: true,
    cssCodeSplit: false,
    sourcemap: false,
    lib: {
      entry: 'src/viewer/main.tsx',
      name: 'Sheet2DashViewer',
      formats: ['iife'],
      fileName: () => 'viewer.js',
      cssFileName: 'viewer',
    },
  },
});

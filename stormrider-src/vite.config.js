import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The portfolio is served by GitHub Pages straight from the repository, so the
// playable build is written next to this source folder, into /stormrider.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: '../stormrider',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
  },
});

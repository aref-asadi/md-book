import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative base ensures seamless deployment on GitHub Pages (project or root site)
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset URLs, so the same build works on GitHub Pages and at a domain root.
  base: './',
  plugins: [react(), tailwindcss()],
  // The speech worker loads its library in parts, which only modules can do.
  worker: { format: 'es' },
});

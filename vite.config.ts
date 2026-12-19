import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Cloudflare Pages: build `npm run build`, output `dist/`, base `/`.
export default defineConfig({
  base: '/',
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three') || id.includes('node_modules/gsap')) return 'vendor';
        },
      },
      input: {
        main: resolve(__dirname, 'index.html'),
        list: resolve(__dirname, 'list.html'),
      },
    },
  },
});

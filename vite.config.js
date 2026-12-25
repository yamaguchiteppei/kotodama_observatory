import { defineConfig } from 'vite';

// GitHub Pages の「main ブランチの /docs」からそのまま配信できるように、docs へ相対パスで出力する。
export default defineConfig({
  base: './',
  build: { outDir: 'docs', emptyOutDir: true, chunkSizeWarningLimit: 1200 },
});

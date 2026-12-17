import { defineConfig } from 'vitest/config';

export default defineConfig({
  publicDir: 'public',
  build: {
    outDir: 'dist/workbench',
    emptyOutDir: true,
  },
  test: {
    environment: 'jsdom',
    globals: true,
  },
});

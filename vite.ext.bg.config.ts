import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const rootDir = dirname(fileURLToPath(import.meta.url));

function copyManifestOnlyPlugin(): Plugin {
  return {
    name: 'copy-manifest-only',
    closeBundle() {
      const outDir = resolve(rootDir, 'dist/extension');
      mkdirSync(outDir, { recursive: true });
      copyFileSync(
        resolve(rootDir, 'public/manifest.json'),
        resolve(outDir, 'manifest.json'),
      );
    },
  };
}

export default defineConfig({
  publicDir: false,
  plugins: [copyManifestOnlyPlugin()],
  build: {
    outDir: 'dist/extension',
    emptyOutDir: false,
    lib: {
      entry: resolve(rootDir, 'src/extension/background.ts'),
      formats: ['es'],
      fileName: () => 'background.js',
    },
  },
});

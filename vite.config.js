import { defineConfig } from 'vite';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { VERSION } from './src/version.js';

export default defineConfig({
  base: './',
  publicDir: 'public',
  plugins: [{
    name: 'gereh-versioned-service-worker',
    apply: 'build',
    async closeBundle() {
      const workerPath = resolve(process.cwd(), 'dist/sw.js');
      const source = await readFile(workerPath, 'utf8');
      if (!source.includes('__GEREH_CACHE_VERSION__')) {
        throw new Error('Service worker cache version placeholder is missing.');
      }
      await writeFile(workerPath, source.replace('__GEREH_CACHE_VERSION__', VERSION));
    },
  }],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
  },
});

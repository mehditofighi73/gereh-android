import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { VERSION } from './src/version.js';
import { defineConfig } from 'vite';

const injectServiceWorkerVersion = {
  name: 'gereh-sw-version',
  apply: 'build',
  async closeBundle() {
    const path = resolve('dist/sw.js');
    let source = await readFile(path, 'utf8');
    if (!source.includes('__GEREH_VERSION__')) {
      throw new Error('Service worker version placeholder was not found.');
    }
    source = source.replaceAll('__GEREH_VERSION__', VERSION);
    await writeFile(path, source);
  },
};

export default defineConfig({
  plugins: [injectServiceWorkerVersion],
  base: './',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
  },
});

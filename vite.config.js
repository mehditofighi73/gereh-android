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
  define: {
    // F-Droid build variant: GEREH_FDROID=1 disables the in-app updater.
    __GEREH_FDROID__: JSON.stringify(process.env.GEREH_FDROID === '1'),
  },
  plugins: [injectServiceWorkerVersion],
  base: './',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
});

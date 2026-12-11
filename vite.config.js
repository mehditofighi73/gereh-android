import { defineConfig } from 'vite';
import { VERSION } from './src/version.js';

export default defineConfig({
  base: './',
  publicDir: 'public',
  plugins: [{ name: 'gereh-versioned-service-worker', apply: 'build', generateBundle(_options, bundle) {
    const worker = bundle['sw.js'];
    if (!worker || worker.type !== 'asset') throw new Error('The offline service worker was not emitted.');
    worker.source = String(worker.source).replace('__GEREH_CACHE_VERSION__', VERSION);
    if (String(worker.source).includes('__GEREH_CACHE_VERSION__')) throw new Error('Service worker cache version was not replaced.');
  } }],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
  },
});

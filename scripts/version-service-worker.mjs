import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const versionSource = await readFile(resolve(root, 'src/version.js'), 'utf8');
const match = versionSource.match(/export const VERSION = ['"]([^'"]+)['"]/);
if (!match) throw new Error('Could not read VERSION from src/version.js.');

const serviceWorkerPath = resolve(root, 'dist/sw.js');
let serviceWorker = await readFile(serviceWorkerPath, 'utf8');
const cacheVersion = match[1].replace(/[^a-zA-Z0-9._-]/g, '-');
if (!serviceWorker.includes('__GEREH_CACHE_VERSION__')) {
  throw new Error('Service worker cache-version placeholder is missing.');
}
serviceWorker = serviceWorker.replaceAll('__GEREH_CACHE_VERSION__', cacheVersion);
await writeFile(serviceWorkerPath, serviceWorker);
console.log('Versioned service worker cache: gereh-shell-' + cacheVersion);

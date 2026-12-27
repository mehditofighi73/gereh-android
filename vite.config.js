import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { VERSION } from './src/version.js';
import { defineConfig } from 'vite';

const FDROID_BUILD = process.env.GEREH_FDROID === '1';

/**
 * F-Droid build variant: the updater modules are resolved to inert stubs so
 * no release-check/download code or update URL exists in the bundle at all
 * (not merely disabled). «چه‌خبر؟» lives in src/core/whats-new.js and is
 * not stubbed. The GitHub build resolves the real modules unchanged.
 */
const FDROID_STUBS = new Map([
  ['core/release-update.js', 'src/core/fdroid-stubs/release-update.js'],
  ['core/update-policy.js', 'src/core/fdroid-stubs/update-policy.js'],
  ['core/download-progress.js', 'src/core/fdroid-stubs/download-progress.js'],
  ['native-updater.js', 'src/fdroid-stubs/native-updater.js'],
]);

const stubUpdaterForFdroid = {
  name: 'gereh-fdroid-stub-updater',
  enforce: 'pre',
  resolveId(source, importer) {
    if (!FDROID_BUILD || !importer || importer.includes('fdroid-stubs')) return null;
    for (const [suffix, stub] of FDROID_STUBS) {
      if (source.endsWith(suffix)) return resolve(stub);
    }
    return null;
  },
};

let buildOutDir = 'dist';
const injectServiceWorkerVersion = {
  name: 'gereh-sw-version',
  apply: 'build',
  configResolved(config) {
    buildOutDir = config.build.outDir;
  },
  async closeBundle() {
    const path = resolve(buildOutDir, 'sw.js');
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
    // F-Droid build variant: GEREH_FDROID=1 removes the in-app updater.
    __GEREH_FDROID__: JSON.stringify(FDROID_BUILD),
  },
  plugins: [stubUpdaterForFdroid, injectServiceWorkerVersion],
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

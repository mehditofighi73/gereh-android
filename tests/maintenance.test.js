import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { VERSION } from '../src/version.js';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('PWA shell uses a versioned cache, precaches icons and refreshes documents from network first', async () => {
  const sw = await read('public/sw.js');
  assert.match(sw, /const VERSION = '__GEREH_VERSION__'/);
  assert.match(sw, /VERSION\.startsWith\('__'\)/);
  assert.doesNotMatch(sw, /gereh-shell-v\d+\.\d+\.\d+/);
  const vite = await read('vite.config.js');
  assert.match(vite, /\{ VERSION \} from '\.\/src\/version\.js'/);
  assert.match(vite, /replaceAll\('__GEREH_VERSION__', VERSION\)/);
  assert.match(sw, /request\.mode === 'navigate'/);
  assert.match(sw, /const response = await fetch\(request\)/);
  assert.match(sw, /icon-192\.png/);
  assert.match(sw, /icon-512\.png/);
  assert.match(sw, /caches\.delete\(key\)/);
});

test('Node runtime is pinned and Playwright is a declared development dependency', async () => {
  const pkg = JSON.parse(await read('package.json'));
  assert.equal(pkg.engines.node, '>=22 <23');
  assert.equal(pkg.devDependencies['@playwright/test'], '^1.65.2');
  assert.equal((await read('.nvmrc')).trim(), '22');
});

test('native Capacitor builds unregister old service workers and keep the debug hook development-only', async () => {
  const main = await read('src/main.js');
  assert.match(main, /if \(import\.meta\.env\.DEV\)\s*\{\s*window\.__gereh = app;/);
  assert.match(main, /if \(isNative\(\) && 'serviceWorker' in navigator\)/);
  assert.match(main, /getRegistrations\(\)/);
  assert.match(main, /registration\.unregister\(\)/);
  assert.match(main, /else if \('serviceWorker' in navigator/);
});

test('release workflow is tag-only and uses a Gradle init script', async () => {
  const workflow = await read('.github/workflows/release.yml');
  assert.match(workflow, /tags:\s*\n\s+- "v\*"/);
  assert.doesNotMatch(workflow, /feature\/v1\.0\.2-progression|branches:/);
  assert.match(workflow, /-I \.\.\/scripts\/release-signing\.init\.gradle/);
  const initScript = await read('scripts/release-signing.init.gradle');
  assert.match(initScript, /beforeProject/);
  assert.match(initScript, /finalizeDsl/);
  assert.doesNotMatch(initScript, /projectsEvaluated/);
  assert.doesNotMatch(workflow, /configure-signing\.mjs|refs\/heads\/v/);
});

test('manifest separates standard PNG icons from the SVG icon', async () => {
  const manifest = JSON.parse(await read('public/manifest.webmanifest'));
  const icons = manifest.icons;
  assert.ok(icons.some((icon) => icon.src === 'assets/icon-192.png' && icon.sizes === '192x192' && icon.purpose === 'any'));
  assert.ok(icons.some((icon) => icon.src === 'assets/icon-512.png' && icon.sizes === '512x512' && icon.purpose === 'any'));
  assert.ok(icons.every((icon) => !(icon.purpose || '').includes('maskable') || icon.type === 'image/png'));
});

test('PKCS12 keystore extensions are ignored by git', async () => {
  const ignore = await read('.gitignore');
  assert.match(ignore, /^\*\.p12$/m);
  assert.match(ignore, /^\*\.pfx$/m);
  assert.match(ignore, /^\*\.pkcs12$/m);
});

test('package metadata and lockfile stay in sync with the app release version', async () => {
  const pkg = JSON.parse(await read('package.json'));
  const lock = JSON.parse(await read('package-lock.json'));
  assert.equal(pkg.version, VERSION);
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
});

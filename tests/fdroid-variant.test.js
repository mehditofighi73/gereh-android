import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { FDROID_BUILD, UPDATER_ENABLED } from '../src/core/build-variant.js';
import { VERSION } from '../src/version.js';
import { getAndroidVersionMetadata } from '../scripts/android-version.mjs';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('default build keeps the updater enabled', () => {
  // Unit tests run without the Vite define, i.e. the GitHub variant.
  assert.equal(FDROID_BUILD, false);
  assert.equal(UPDATER_ENABLED, true);
});

test('vite config and patch script share the GEREH_FDROID switch', async () => {
  const vite = await read('vite.config.js');
  assert.match(vite, /GEREH_FDROID === '1'/);
  const patch = await read('scripts/patch-android-updater.mjs');
  assert.match(patch, /process\.env\.GEREH_FDROID === '1'/);
  assert.match(patch, /android\\.permission\\.INTERNET/);
  const app = await read('src/app.js');
  assert.match(app, /UPDATER_ENABLED/);
});

test('fastlane metadata respects F-Droid limits for both locales', async () => {
  const { versionCode } = getAndroidVersionMetadata(VERSION);
  for (const locale of ['en-US', 'fa-IR']) {
    const base = `fastlane/metadata/android/${locale}/`;
    const title = (await read(base + 'title.txt')).trim();
    assert.ok(title.length > 0 && title.length <= 50, `${locale} title`);
    const short = (await read(base + 'short_description.txt')).trim();
    assert.ok([...short].length <= 80, `${locale} short description: ${[...short].length}`);
    assert.ok(!short.endsWith('.') && !short.endsWith('۔'), `${locale} short period`);
    const full = (await read(base + 'full_description.txt')).trim();
    assert.ok(full.length > 200 && full.length <= 4000, `${locale} full description`);
    const changelog = (await read(`${base}changelogs/${versionCode}.txt`)).trim();
    assert.ok(changelog.length > 0 && changelog.length <= 500, `${locale} changelog`);
    const icon = await stat(new URL('../' + base + 'images/icon.png', import.meta.url));
    assert.ok(icon.size > 0, `${locale} icon`);
  }
});

test('F-Droid bundle contains no updater code or update URL', async () => {
  const { execFile } = await import('node:child_process');
  const { mkdtemp, readdir, readFile: read } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { promisify } = await import('node:util');
  const run = promisify(execFile);
  const viteBin = new URL('../node_modules/vite/bin/vite.js', import.meta.url).pathname;
  const buildBundle = async (env) => {
    const outDir = await mkdtemp(join(tmpdir(), 'gereh-build-'));
    await run(process.execPath, [viteBin, 'build', '--outDir', outDir], {
      cwd: new URL('..', import.meta.url).pathname,
      env: { ...process.env, ...env },
    });
    const assets = await readdir(join(outDir, 'assets'));
    let bundle = '';
    for (const name of assets.filter((n) => n.endsWith('.js'))) {
      bundle += await read(join(outDir, 'assets', name), 'utf8');
    }
    return bundle;
  };
  const fdroid = await buildBundle({ GEREH_FDROID: '1' });
  for (const needle of ['api.github.com', 'releases/latest', 'GerehUpdater', 'browser_download_url']) {
    assert.ok(!fdroid.includes(needle), `F-Droid bundle must not contain ${needle}`);
  }
  const github = await buildBundle({});
  assert.ok(github.includes('api.github.com'), 'GitHub bundle keeps the updater');
  assert.ok(github.includes('GerehUpdater'), 'GitHub bundle keeps the updater plugin');
});

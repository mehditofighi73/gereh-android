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
  assert.match(vite, /__GEREH_FDROID__.*GEREH_FDROID === '1'/s);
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

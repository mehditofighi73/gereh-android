import test from 'node:test';
import assert from 'node:assert/strict';
import { refreshSettingsLanguage } from '../src/ui/settings-language.js';
import { readFile } from 'node:fs/promises';

test('changing language from settings refreshes the open modal in the new language', () => {
  const events = [];
  const level = { id: 'level-7', name: { fa: 'گره هفتم', en: 'Seventh Knot' } };

  refreshSettingsLanguage({
    value: 'en',
    setLang: (value) => events.push(['language', value]),
    renderMenu: () => events.push(['menu']),
    renderLevels: (chapter) => events.push(['levels', chapter]),
    currentChapter: 3,
    level,
    updateGameName: (currentLevel) => events.push(['game-name', currentLevel.id]),
    reopenSettings: () => events.push(['settings-modal']),
  });

  assert.deepEqual(events, [
    ['language', 'en'],
    ['menu'],
    ['levels', 3],
    ['game-name', 'level-7'],
    ['settings-modal'],
  ]);
});

test('changing language from settings refreshes the modal even when no game is active', () => {
  const events = [];

  refreshSettingsLanguage({
    value: 'fa',
    setLang: (value) => events.push(['language', value]),
    renderMenu: () => events.push(['menu']),
    renderLevels: (chapter) => events.push(['levels', chapter]),
    currentChapter: 1,
    level: null,
    updateGameName: () => events.push(['unexpected-game-name']),
    reopenSettings: () => events.push(['settings-modal']),
  });

  assert.deepEqual(events, [
    ['language', 'fa'],
    ['menu'],
    ['levels', 1],
    ['settings-modal'],
  ]);
});

test('about modal and home banner share one update progress state', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  // Both surfaces render through the shared progress view.
  assert.match(app, /function renderProgressView\(ids\)/);
  assert.match(app, /progress: 'update-banner-progress'/);
  assert.match(app, /progress: 'about-update-progress'/);
  assert.match(app, /function renderAboutUpdate\(\)/);
  assert.match(app, /renderAboutUpdate\(\);\s*\n\s*refreshNativeUpdateDiagnostics\(\);\s*\n\s*if \(isNative\(\) && updateState\.asset/);
  // Polling is single-flight per download, so reopening About or the banner
  // attaches to the existing download instead of duplicating it.
  assert.match(app, /if \(updatePollPromise && updatePollDownloadId === downloadId\) return updatePollPromise;/);
  assert.match(html, /id="update-banner-progress" role="progressbar"/);
  assert.match(app, /id="about-update-progress" role="progressbar"/);
  assert.match(app, /id="about-update-percent"/);
  assert.match(app, /id="about-update-sizes"/);
});


test('about diagnostics and verify-pending retry are wired into the shared state', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /id="about-update-diagnostics"/);
  assert.match(app, /function renderUpdateDiagnostics\(\)/);
  assert.match(app, /Intl\.DateTimeFormat\(i18n\.lang === 'fa' \? 'fa-IR' : 'en-GB'/);
  assert.match(app, /'verify-pending'/);
  assert.match(app, /normalizeVerificationOutcome\(verification\)/);
  assert.match(app, /about\.updateChecksumNetworkFailed/);
  assert.match(app, /updateLastCheckFailureAt/);
});

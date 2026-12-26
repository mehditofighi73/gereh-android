import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
}

test('schema-1 backup import strips unknown display fields and rejects untrusted cosmetics', () => {
  const store = createStore(memoryStorage());
  const backup = {
    schema: 1,
    settings: {
      lang: 'fa',
      theme: 'dark',
      sound: true,
      haptics: true,
      debugHtml: '<img src=x onerror=alert(1)>',
      cosmetics: { avatar: '<img src=x onerror=alert(1)>', theme: 'theme-midnight' },
    },
    progress: {
      levels: {},
      daily: {
        '2026-12-11': {
          done: true,
          time: 1200,
          moves: 8,
          adaptiveTier: 'balanced',
          injectedMarkup: '<svg onload=alert(1)>',
        },
      },
      bonus: { done: false, bestTime: null, bestMoves: null, stars: 0 },
      adaptiveHistory: [],
    },
  };

  assert.equal(store.importData(backup), true);
  assert.equal(store.getCosmetics().avatar, 'default');
  const restored = store.exportData();
  assert.equal('debugHtml' in restored.settings, false);
  assert.equal('injectedMarkup' in restored.progress.daily['2026-12-11'], false);
  assert.deepEqual(restored.progress.daily['2026-12-11'], {
    done: true, time: 1200, moves: 8, adaptiveTier: 'balanced',
  });
});

test('daily backup entries reject non-numeric move counts', () => {
  const store = createStore(memoryStorage());
  const backup = {
    schema: 1,
    settings: { lang: 'fa', theme: 'dark' },
    progress: {
      levels: {},
      daily: { '2026-12-11': { done: true, moves: '<img>' } },
      bonus: { done: false, bestTime: null, bestMoves: null, stars: 0 },
      adaptiveHistory: [],
    },
  };
  assert.equal(store.importData(backup), false);
});

test('restore point snapshots current progress and restores it after an import', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  store.recordLevel('level-1', { time: 1000, moves: 5, stars: 3, chapter: 1 });
  assert.equal(store.restorePointInfo(), null);
  assert.equal(store.saveRestorePoint(new Date('2026-12-27T00:00:00.000Z')), true);
  assert.equal(store.restorePointInfo().savedAt, '2026-12-27T00:00:00.000Z');

  // Importing a different backup replaces progress...
  const imported = {
    schema: 1,
    settings: { lang: 'en' },
    progress: { levels: {}, daily: {}, bonus: { done: false, bestTime: null, bestMoves: null, stars: 0 }, adaptiveHistory: [] },
  };
  assert.equal(store.importData(imported), true);
  assert.equal(store.isLevelDone('level-1'), false);

  // ...and the restore point brings the pre-import progress back.
  assert.equal(store.restoreRestorePoint(), true);
  assert.equal(store.isLevelDone('level-1'), true);
  assert.equal(store.levelResult('level-1').stars, 3);
});

test('a corrupt restore point never touches current progress', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  store.recordLevel('level-2', { time: 2000, moves: 7, stars: 2, chapter: 1 });
  storage.setItem('gereh.v1.restore-point', JSON.stringify({
    savedAt: '2026-12-27T00:00:00.000Z',
    backup: { schema: 1, settings: { lang: 'xx' }, progress: { levels: {}, daily: {} } },
  }));
  assert.equal(store.restorePointInfo(), null);
  assert.equal(store.restoreRestorePoint(), false);
  assert.equal(store.isLevelDone('level-2'), true);

  storage.setItem('gereh.v1.restore-point', 'not json at all');
  assert.equal(store.restoreRestorePoint(), false);
  assert.equal(store.isLevelDone('level-2'), true);
});

test('update preferences survive a backup round-trip and reject bad types', () => {
  const store = createStore(memoryStorage());
  assert.equal(store.getSetting('autoUpdateCheck', true), true);
  assert.equal(store.getSetting('autoDownloadUpdate', true), true);
  assert.equal(store.getSetting('updateOnMetered', false), false);
  store.setSetting('autoDownloadUpdate', false);
  store.setSetting('updateOnMetered', true);
  store.setSetting('lastSeenVersion', '2.4.0');

  const restored = createStore(memoryStorage());
  assert.equal(restored.importData(store.exportData()), true);
  assert.equal(restored.getSetting('autoDownloadUpdate', true), false);
  assert.equal(restored.getSetting('updateOnMetered', false), true);
  assert.equal(restored.getSetting('lastSeenVersion', null), '2.4.0');

  const bad = store.exportData();
  bad.settings.autoUpdateCheck = 'yes';
  assert.equal(restored.importData(bad), false);
  const badVersion = store.exportData();
  badVersion.settings.lastSeenVersion = '<script>';
  assert.equal(restored.importData(badVersion), false);
});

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

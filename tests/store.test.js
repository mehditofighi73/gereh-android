import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

test('exports a versioned backup without exposing mutable internal state', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  store.recordLevel('level-1', { time: 42, moves: 18, stars: 3 });
  const backup = store.exportData();
  assert.equal(backup.schema, 1);
  assert.equal(backup.progress.levels['level-1'].stars, 3);
  backup.progress.levels['level-1'].stars = 0;
  assert.equal(store.levelResult('level-1').stars, 3);
});

test('imports a valid backup and persists it for the next launch', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  const backup = {
    schema: 1,
    settings: { lang: 'en', theme: 'light', sound: false },
    progress: { levels: { one: { done: true, bestTime: 30, bestMoves: 12, stars: 2 } }, daily: {} },
  };
  assert.equal(store.importData(backup), true);
  assert.equal(store.getSetting('lang'), 'en');
  assert.equal(store.levelResult('one').stars, 2);
  const restored = createStore(storage);
  assert.equal(restored.getSetting('theme'), 'light');
  assert.equal(restored.isLevelDone('one'), true);
});

test('rejects malformed or unsupported backups without changing progress', () => {
  const store = createStore(memoryStorage());
  store.recordLevel('safe', { time: 10, moves: 5, stars: 1 });
  assert.equal(store.importData({ schema: 99, progress: {} }), false);
  assert.equal(store.importData({ schema: 1, progress: { levels: 'not-an-object' } }), false);
  assert.equal(store.isLevelDone('safe'), true);
});

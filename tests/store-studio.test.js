import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';

function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
  };
}

const savedPuzzle = {
  id: 'studio-123',
  name: 'My knot',
  code: 'G1-abc',
  createdAt: '2026-12-10T00:00:00.000Z',
};

test('custom puzzles persist locally and survive a full backup round trip', () => {
  const storage = memoryStorage();
  const first = createStore(storage);
  assert.equal(first.saveStudioLevel(savedPuzzle), true);

  const reloaded = createStore(storage);
  assert.deepEqual(reloaded.savedStudioLevels(), [savedPuzzle]);

  const backup = reloaded.exportData();
  const restored = createStore(memoryStorage());
  assert.equal(restored.importData(backup), true);
  assert.deepEqual(restored.savedStudioLevels(), [savedPuzzle]);
});

test('importing a legacy backup does not erase puzzles created in the newer Studio', () => {
  const store = createStore(memoryStorage());
  store.saveStudioLevel(savedPuzzle);

  const legacyBackup = {
    schema: 1,
    settings: { lang: 'fa', theme: 'dark', sound: true, haptics: true },
    progress: { levels: {}, daily: {} },
  };
  assert.equal(store.importData(legacyBackup), true);
  assert.deepEqual(store.savedStudioLevels(), [savedPuzzle]);
});

test('saved puzzle collection is bounded and rejects malformed entries', () => {
  const store = createStore(memoryStorage());
  assert.equal(store.saveStudioLevel({ ...savedPuzzle, code: 'bad' }), false);
  for (let i = 0; i < 35; i++) {
    store.saveStudioLevel({ ...savedPuzzle, id: `studio-${i}` });
  }
  assert.equal(store.savedStudioLevels().length, 30);
});

test('Studio save reports storage failures without losing the in-memory list', () => {
  const failingStorage = {
    getItem() { return null; },
    setItem() { throw new Error('quota exceeded'); },
  };
  const store = createStore(failingStorage);
  assert.equal(store.saveStudioLevel(savedPuzzle), false);
  assert.deepEqual(store.savedStudioLevels(), []);
});

test('failed local removal keeps the saved puzzle available in memory', () => {
  const values = new Map();
  let failWrites = false;
  const storage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) {
      if (failWrites) throw new Error('storage unavailable');
      values.set(key, String(value));
    },
  };
  const store = createStore(storage);
  assert.equal(store.saveStudioLevel(savedPuzzle), true);
  failWrites = true;
  assert.equal(store.removeStudioLevel(savedPuzzle.id), false);
  assert.deepEqual(store.savedStudioLevels(), [savedPuzzle]);
});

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

const motif = {
  id: 'motif-1',
  name: 'Rosette',
  code: 'M1-eyJzY2hlbWEiOjF9',
  createdAt: '2026-12-10T00:00:00.000Z',
};

test('motifs persist locally and survive backup export/import', () => {
  const storage = memoryStorage();
  const first = createStore(storage);
  assert.equal(first.saveMotif(motif), true);
  assert.deepEqual(createStore(storage).savedMotifs(), [motif]);
  const restored = createStore(memoryStorage());
  assert.equal(restored.importData(first.exportData()), true);
  assert.deepEqual(restored.savedMotifs(), [motif]);
});

test('legacy backups preserve existing Studio puzzles and saved motifs', () => {
  const store = createStore(memoryStorage());
  store.saveMotif(motif);
  const legacy = {
    schema: 1,
    settings: { lang: 'fa', theme: 'dark', sound: true, haptics: true },
    progress: { levels: {}, daily: {} },
  };
  assert.equal(store.importData(legacy), true);
  assert.deepEqual(store.savedMotifs(), [motif]);
});

test('motif collection replaces by ID, caps at 30, and rejects invalid codes', () => {
  const store = createStore(memoryStorage());
  assert.equal(store.saveMotif({ ...motif, code: 'invalid' }), false);
  assert.equal(store.saveMotif({ ...motif, name: 'Updated' }), true);
  assert.equal(store.savedMotifs()[0].name, 'Updated');
  for (let i = 0; i < 35; i++) {
    assert.equal(store.saveMotif({ ...motif, id: `motif-${i}` }), true);
  }
  assert.equal(store.savedMotifs().length, 30);
});

test('failed motif persistence rolls back the in-memory collection', () => {
  const storage = {
    getItem() { return null; },
    setItem() { throw new Error('quota exceeded'); },
  };
  const store = createStore(storage);
  assert.equal(store.saveMotif(motif), false);
  assert.deepEqual(store.savedMotifs(), []);
});

test('failed motif removal leaves the motif available', () => {
  const values = new Map();
  let fail = false;
  const storage = {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) {
      if (fail) throw new Error('storage unavailable');
      values.set(key, String(value));
    },
  };
  const store = createStore(storage);
  assert.equal(store.saveMotif(motif), true);
  fail = true;
  assert.equal(store.removeMotif(motif.id), false);
  assert.deepEqual(store.savedMotifs(), [motif]);
});

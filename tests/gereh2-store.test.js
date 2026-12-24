import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
}

test('store preserves legacy schema-1 backup import and keeps new Gereh 2.0 slices optional', () => {
  const store = createStore(memoryStorage());
  const legacy = {
    schema: 1,
    settings: { lang: 'fa', theme: 'dark', sound: true },
    progress: {
      levels: { 'c1-01': { done: true, bestTime: 9000, bestMoves: 8, stars: 3, chapter: 1 } },
      daily: {},
    },
  };
  assert.equal(store.importData(legacy), true);
  assert.equal(store.isLevelDone('c1-01'), true);
  assert.equal(store.getSetting('reducedMotion', false), false);
  assert.equal(store.knotworkUnlocks().unlockedCount >= 1, true);
  assert.equal(store.exportData().schema, 1);
});

test('store strictly rejects invalid Gereh 2.0 fields in backups', () => {
  const store = createStore(memoryStorage());
  assert.equal(store.importData({
    schema: 1,
    settings: {},
    progress: { levels: {}, daily: {}, knotwork: { activePalette: 'nope' } },
  }), false);
  assert.equal(store.importData({
    schema: 1,
    settings: {},
    progress: { levels: {}, daily: {}, workshop: { items: [{ id: 'BAD ID' }] } },
  }), false);
});

test('knotwork artwork save, rename, delete, workshop save, and live stats persist cleanly', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  store.updateKnotworkPrefs({ activePalette: 'gold', frame: 'arch', density: 3 });
  const art = store.saveKnotworkArtwork({ name: 'شمسه طلایی' });
  assert.equal(store.renameKnotworkArtwork(art.id, 'تابلوی کاشان'), true);
  assert.equal(store.knotworkState().artworks[0].name, 'تابلوی کاشان');
  assert.equal(store.saveWorkshopItem({
    title: 'کارگاه اول',
    w: 4,
    h: 4,
    preset: 'girih',
    palette: 'gold',
    folds: 8,
    strands: [[[0.1, 0.1], [0.9, 0.9]]],
  }) !== null, true);
  const live = store.recordLiveSolve({ fingerprint: '5x5##0:0,0', uniqueness: 'unique' });
  assert.equal(live.solved, 1);
  assert.equal(live.uniqueSolved, 1);
  store.recordSolveStat('live', { stars: 3, time: 12000, difficulty: 4 });

  // Reload from storage to confirm durability
  const reloaded = createStore(storage);
  assert.equal(reloaded.knotworkState().activePalette, 'gold');
  assert.equal(reloaded.knotworkState().artworks.length, 1);
  assert.equal(reloaded.workshopItems().length, 1);
  assert.equal(reloaded.liveFingerprints().length, 1);
  assert.equal(reloaded.deleteKnotworkArtwork(art.id), true);
  assert.equal(reloaded.knotworkState().artworks.length, 0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KNOTWORK_COLLECTIONS,
  KNOTWORK_PALETTES,
  KNOTWORK_TILES,
  spiralCoords,
  buildKnotworkCatalog,
  computeKnotworkUnlockState,
  getConnectedEdges,
  getKnotworkPalette,
  defaultKnotworkState,
  normalizeKnotworkState,
} from '../src/core/knotwork.js';

test('spiralCoords produces unique contiguous integer coordinates with zero overlaps', () => {
  const coords = spiralCoords(120);
  assert.equal(coords.length, 120);
  assert.deepEqual(coords[0], { gx: 0, gy: 0 });
  const seen = new Set();
  for (let i = 0; i < coords.length; i++) {
    const { gx, gy } = coords[i];
    assert.ok(Number.isInteger(gx) && Number.isInteger(gy));
    const key = `${gx},${gy}`;
    assert.equal(seen.has(key), false, `duplicate coordinate ${key}`);
    seen.add(key);
    if (i > 0) {
      const manhattan = Math.abs(gx - coords[i - 1].gx) + Math.abs(gy - coords[i - 1].gy);
      assert.equal(manhattan, 1, `non-adjacent step at index ${i}`);
    }
  }
});

test('catalog contains 60 base tiles across 5 architectural collections and supports extension', () => {
  assert.equal(KNOTWORK_COLLECTIONS.length, 5);
  assert.equal(KNOTWORK_TILES.length, 60);
  const extended = buildKnotworkCatalog([
    { id: 'kw-extra-01', collectionId: 'shamsa', motif: 'shamsa', slot: 13, folds: 12, innerRatio: 0.4, ringCount: 2, rotation: 0, rarity: 'master', unlockLevelCount: 180, unlockChapter: null, titleFa: 'اضافی', titleEn: 'Extra' },
  ]);
  assert.equal(extended.length, 61);
  assert.equal(new Set(extended.map((t) => `${t.gx},${t.gy}`)).size, 61);
});

test('unlock progression is deterministic, idempotent, and scales with levels, mirror, daily, and live solves', () => {
  const empty = computeKnotworkUnlockState({});
  assert.equal(empty.unlockedCount, 1);
  assert.equal(empty.unlockedIds[0], 'kw-shamsa-01');
  assert.ok(empty.nextTile);

  const progress = {
    levels: {
      'c1-01': { done: true, stars: 3, chapter: 1 },
      'c1-02': { done: true, stars: 3, chapter: 1 },
      'c1-03': { done: true, stars: 3, chapter: 1 },
      'c1-04': { done: true, stars: 3, chapter: 1 },
    },
    mirror: { 'm-01': { done: true }, 'm-02': { done: true } },
    daily: { '2026-12-01': { done: true }, '2026-12-02': { done: true } },
    live: { solved: 4, uniqueSolved: 2 },
  };
  const a = computeKnotworkUnlockState(progress);
  const b = computeKnotworkUnlockState(progress);
  assert.deepEqual(a.unlockedIds, b.unlockedIds);
  // 4 levels + 1 perfect bonus + 2 mirror + 1 daily bonus + 2 live bonus = 10
  assert.equal(a.effectiveScore, 10);
  assert.ok(a.unlockedCount > empty.unlockedCount);
});

test('getConnectedEdges accurately detects orthogonal neighbor links', () => {
  const unlocked = new Set(['0,0', '1,0', '0,-1']);
  assert.deepEqual(getConnectedEdges({ gx: 0, gy: 0 }, unlocked), {
    right: true,
    left: false,
    up: true,
    down: false,
  });
});

test('normalizeKnotworkState validates strictly and falls back gracefully when non-strict', () => {
  const valid = defaultKnotworkState();
  assert.deepEqual(normalizeKnotworkState(valid, true), valid);
  assert.equal(normalizeKnotworkState({ activePalette: 'invalid' }, true), null);
  assert.equal(normalizeKnotworkState({ density: 9 }, true), null);
  assert.equal(normalizeKnotworkState({ artworks: [{ id: 'bad id with spaces' }] }, true), null);
  assert.equal(normalizeKnotworkState({ activePalette: 'invalid' }, false).activePalette, KNOTWORK_PALETTES[0].id);
  assert.equal(getKnotworkPalette('missing').id, 'turquoise');
});

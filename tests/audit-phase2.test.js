import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { safeCellIndex } from '../src/core/grid.js';
import { MAX_BOARD_DIM, normalizeLevel, validateLevel, validateRawLevel } from '../src/core/level.js';
import {
  createState,
  pressCell,
  dragTo,
  reopenStroke,
  endStroke,
  undo,
  redo,
  resetStrands,
} from '../src/core/state.js';
import {
  createStore,
  MAX_BACKUP_BYTES,
  isSafeObjectKey,
  parseBackupJson,
} from '../src/store.js';
import { resolveEffectiveReducedMotion } from '../src/core/reduced-motion.js';
import { resolveHint } from '../src/core/hint.js';
import { MIRROR_LEVELS } from '../src/data/mirror-levels.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function simpleLevel() {
  return normalizeLevel({
    id: 'audit-simple',
    w: 3,
    h: 2,
    colors: 2,
    walls: [],
    dots: [[0, 0, 0], [2, 0, 0], [0, 1, 1], [2, 1, 1]],
    prefill: {},
    solution: [
      [[0, 0], [1, 0], [2, 0]],
      [[0, 1], [1, 1], [2, 1]],
    ],
  });
}

test('A.1 safeCellIndex rejects negative, out-of-bounds, non-integer, and invalid dims', () => {
  assert.equal(safeCellIndex(4, 3, 0, 0), 0);
  assert.equal(safeCellIndex(4, 3, 3, 2), 11);
  assert.equal(safeCellIndex(4, 3, -1, 0), -1);
  assert.equal(safeCellIndex(4, 3, 4, 0), -1);
  assert.equal(safeCellIndex(4, 3, 0, 3), -1);
  assert.equal(safeCellIndex(4, 3, 1.5, 0), -1);
  assert.equal(safeCellIndex(4, 3, '1', 0), -1);
  assert.equal(safeCellIndex(0, 3, 0, 0), -1);
  assert.equal(safeCellIndex(4, -2, 0, 0), -1);
  assert.equal(safeCellIndex(NaN, 3, 0, 0), -1);
});

test('A.2 validateRawLevel and normalizeLevel reject malformed, oversized, duplicate, and OOB definitions', () => {
  assert.ok(validateRawLevel(null).length > 0);
  assert.ok(validateRawLevel([]).length > 0);
  assert.throws(() => normalizeLevel(null));
  assert.throws(() => normalizeLevel({ id: 'bad-dim', w: 0, h: 4, colors: 1 }));
  assert.throws(() => normalizeLevel({ id: 'huge', w: MAX_BOARD_DIM + 1, h: 4, colors: 1 }));
  assert.throws(() => normalizeLevel({ id: 'bad-colors', w: 4, h: 4, colors: 99 }));
  assert.throws(() => normalizeLevel({ id: 'neg-wall', w: 4, h: 4, colors: 1, walls: [[-1, 0]], dots: [] }));
  assert.throws(() => normalizeLevel({ id: 'oob-dot', w: 4, h: 4, colors: 1, dots: [[4, 0, 0]] }));
  assert.throws(() => normalizeLevel({ id: 'dup-wall', w: 4, h: 4, colors: 1, walls: [[1, 1], [1, 1]], dots: [] }));
  assert.throws(() => normalizeLevel({ id: 'dup-dot', w: 4, h: 4, colors: 2, dots: [[1, 1, 0], [1, 1, 1]] }));
  assert.throws(() => normalizeLevel({ id: 'bad-prefill', w: 4, h: 4, colors: 1, prefill: { 0: [[0, 9]] } }));
  assert.throws(() => normalizeLevel({ id: 'bad-sol', w: 4, h: 4, colors: 1, solution: [[[9, 0]]] }));

  assert.ok(validateLevel({ w: -1, h: 2 }).length > 0);
  const badNormalized = { ...simpleLevel(), solution: [[0, 999], [3, 4, 5]] };
  assert.ok(validateLevel(badNormalized).some((p) => p.includes('out of bounds')));
});

test('A.3 every raw level in levels.source.json and MIRROR_LEVELS passes validateRawLevel', () => {
  const raw = JSON.parse(fs.readFileSync('src/data/levels.source.json', 'utf8'));
  assert.equal(raw.levels.length, 180);
  const ids = new Set();
  for (const def of raw.levels) {
    assert.ok(!ids.has(def.id), `duplicate campaign id: ${def.id}`);
    ids.add(def.id);
    const problems = validateRawLevel(def);
    assert.deepEqual(problems, [], `raw validation failed for ${def.id}: ${problems.join('; ')}`);
  }
  const mirrorIds = new Set();
  for (const def of MIRROR_LEVELS) {
    assert.ok(!mirrorIds.has(def.id), `duplicate mirror id: ${def.id}`);
    mirrorIds.add(def.id);
    const problems = validateRawLevel(def);
    assert.deepEqual(problems, [], `raw validation failed for mirror ${def.id}: ${problems.join('; ')}`);
  }
});

test('B.1 backup parser enforces size limits and rejects invalid/non-object JSON and prototype keys', () => {
  assert.equal(parseBackupJson(''), null);
  assert.equal(parseBackupJson('[]'), null);
  assert.equal(parseBackupJson('"hello"'), null);
  assert.equal(parseBackupJson('{bad'), null);
  assert.equal(parseBackupJson('{"a":1}', 4), null);
  assert.deepEqual(parseBackupJson('{"schema":1}'), { schema: 1 });
  assert.equal(MAX_BACKUP_BYTES, 2 * 1024 * 1024);

  assert.equal(isSafeObjectKey('__proto__'), false);
  assert.equal(isSafeObjectKey('constructor'), false);
  assert.equal(isSafeObjectKey('prototype'), false);
  assert.equal(isSafeObjectKey(''), false);
  assert.equal(isSafeObjectKey('c1-01'), true);

  const store = createStore(memoryStorage());
  store.recordLevel('safe-1', { time: 12, moves: 6, stars: 3 });
  const poisoned = JSON.parse('{"schema":1,"settings":{"lang":"fa"},"progress":{"levels":{"__proto__":{"done":true}},"daily":{}}}');
  assert.equal(store.importData(poisoned), false);
  assert.equal(store.isLevelDone('safe-1'), true);

  // Startup resilience against corrupted progress types (e.g. levels: null)
  const brokenStorage = memoryStorage();
  brokenStorage.setItem('gereh.v1', JSON.stringify({
    settings: { lang: 'en' },
    progress: { levels: null, daily: 'bad', mirror: [] },
  }));
  const recovered = createStore(brokenStorage);
  assert.equal(recovered.getSetting('lang'), 'en');
  assert.deepEqual(recovered.totals(180), { done: 0, total: 180, stars: 0 });
});

test('B.2 pressCell, dragTo, and reopenStroke reject non-integer/NaN/string indices cleanly', () => {
  const state = createState(simpleLevel());
  for (const bad of [NaN, Infinity, -Infinity, 1.5, '0', null, undefined, -1, 6]) {
    assert.deepEqual(pressCell(state, bad), { ok: false, reason: 'out-of-bounds' });
    assert.equal(state.pending, null);
  }
  assert.equal(pressCell(state, 0).ok, true);
  for (const bad of [NaN, 1.5, '1', null, undefined, 99]) {
    assert.deepEqual(dragTo(state, bad), { ok: false, reason: 'out-of-bounds' });
    assert.equal(reopenStroke(state, bad), false);
  }
  endStroke(state);
  assert.equal(state.pending, null);
  assert.equal(state.moves, 0);
});

test('B.3 undo, redo, retrace, resetStrands, and endStroke keep moves, occupancy, strands, and history in sync', () => {
  const state = createState(simpleLevel());
  assert.equal(pressCell(state, 0).ok, true);
  assert.equal(dragTo(state, 1).ok, true);
  assert.equal(dragTo(state, 2).ok, true);
  assert.equal(state.moves, 2);
  assert.deepEqual(state.strands[0], [0, 1, 2]);
  assert.equal(state.occupancy[1], 0);

  // Retrace one step increments moves and frees cell 2
  const ret = dragTo(state, 1);
  assert.equal(ret.ok, true);
  assert.equal(ret.retrace, true);
  assert.equal(state.moves, 3);
  assert.deepEqual(state.strands[0], [0, 1]);
  assert.equal(state.occupancy[2], -1);

  // Mid-stroke cancel leaves completed prefix intact and clears pending
  endStroke(state);
  assert.equal(state.pending, null);
  assert.equal(state.sealed, false);
  assert.deepEqual(state.strands[0], [0, 1]);

  // Undo restores pre-stroke state and moves = 0
  assert.equal(undo(state), true);
  assert.equal(state.moves, 0);
  assert.deepEqual(state.strands[0], []);
  assert.equal(state.occupancy[0], -1);

  // Redo restores [0, 1] and moves = 3
  assert.equal(redo(state), true);
  assert.equal(state.moves, 3);
  assert.deepEqual(state.strands[0], [0, 1]);
  assert.equal(state.occupancy[1], 0);

  // Reset clears board to prefill & moves = 0, and is undoable
  resetStrands(state);
  assert.equal(state.moves, 0);
  assert.deepEqual(state.strands[0], []);
  assert.equal(undo(state), true);
  assert.equal(state.moves, 3);
  assert.deepEqual(state.strands[0], [0, 1]);
});

test('C.1 resolveEffectiveReducedMotion follows OS default and prioritizes explicit in-game choice', () => {
  const osReduce = () => ({ matches: true });
  const osNormal = () => ({ matches: false });

  assert.equal(resolveEffectiveReducedMotion({ hasExplicit: false, savedValue: false, matchMediaFn: osReduce }), true);
  assert.equal(resolveEffectiveReducedMotion({ hasExplicit: false, savedValue: false, matchMediaFn: osNormal }), false);
  // Explicit user override beats OS setting in both directions
  assert.equal(resolveEffectiveReducedMotion({ hasExplicit: true, savedValue: false, matchMediaFn: osReduce }), false);
  assert.equal(resolveEffectiveReducedMotion({ hasExplicit: true, savedValue: true, matchMediaFn: osNormal }), true);

  // Store tracks explicit setting without altering schema-1 default
  const store = createStore(memoryStorage());
  assert.equal(store.hasExplicitSetting('reducedMotion'), false);
  assert.equal(store.getSetting('reducedMotion'), false);
  store.setSetting('reducedMotion', false);
  assert.equal(store.hasExplicitSetting('reducedMotion'), true);
});

test('C.2 resolveHint handles symmetry puzzles without returning broken completions', () => {
  const mirrorLevel = normalizeLevel(MIRROR_LEVELS[0]);
  const state = createState(mirrorLevel);
  const hint = resolveHint(state, mirrorLevel.solution, 1);
  assert.ok(hint);
  assert.equal(hint.kind, 'next');
  assert.ok(Array.isArray(hint.cells) && hint.cells.length === 1);
});

test('C & D static invariants: safe-area, aria-live, lazy knowledge loading, drag cancellation on blur/visibility', () => {
  const css = fs.readFileSync('styles/main.css', 'utf8');
  assert.ok(css.includes('env(safe-area-inset-left)'));
  assert.ok(css.includes('env(safe-area-inset-right)'));
  assert.match(css, /\.modal\s*\{[^}]*env\(safe-area-inset-top\)/s);
  assert.match(css, /\.modal\s*\{[^}]*env\(safe-area-inset-bottom\)/s);

  const html = fs.readFileSync('index.html', 'utf8');
  for (const id of ['board-toast', 'shamsa-toast', 'knotwork-toast', 'workshop-toast']) {
    assert.match(html, new RegExp(`id="${id}"[^>]*role="status"[^>]*aria-live="polite"`));
  }

  const app = fs.readFileSync('src/app.js', 'utf8');
  assert.ok(!app.includes("from './data/knowledge-questions.json'"), 'knowledge JSON must be lazy-loaded');
  assert.ok(app.includes("import('./core/knowledge-quiz.js')"));
  assert.ok(app.includes("window.addEventListener('blur', cancelActiveDrags)"));
  assert.ok(app.includes('if (file.size > MAX_BACKUP_BYTES)'));

  const knotwork = fs.readFileSync('src/render/knotwork-canvas.js', 'utf8');
  assert.ok(knotwork.includes("addEventListener('pointercancel', handlePointerCancel)"));
});

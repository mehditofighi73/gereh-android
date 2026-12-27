import test from 'node:test';
import assert from 'node:assert/strict';

import { cellIndex } from '../src/core/grid.js';
import { normalizeLevel, validateLevel } from '../src/core/level.js';
import {
  normalizeSymmetry,
  reflectXY,
  reflectCell,
  isOnMirrorAxis,
  reflectPath,
  areStrandsMirrored,
  validateBoardSymmetry,
  validateMirrorLevel,
} from '../src/core/symmetry.js';
import {
  createState,
  pressCell,
  dragTo,
  endStroke,
  undo,
  redo,
  resetStrands,
} from '../src/core/state.js';
import { checkSolved } from '../src/core/validate.js';
import { countCompletions } from '../src/core/solver.js';
import { MIRROR_VARIANTS, MIRROR_LEVELS } from '../src/data/mirror-levels.js';
import { LEVELS } from '../src/data/levels.js';
import { createStore } from '../src/store.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

/**
 * Canonical puzzle signature under all 8 dihedral board symmetries
 * (rotations/reflections, including reflection across the mirror axis).
 * Colour labels are erased but dot grouping per colour is kept, so two
 * levels share a signature only if they are the same puzzle up to symmetry.
 */
function canonicalSignature(def) {
  const transforms = [
    (x, y, w, h) => [x, y, w, h],
    (x, y, w, h) => [h - 1 - y, x, h, w],
    (x, y, w, h) => [w - 1 - x, h - 1 - y, w, h],
    (x, y, w, h) => [y, w - 1 - x, h, w],
    (x, y, w, h) => [w - 1 - x, y, w, h],
    (x, y, w, h) => [x, h - 1 - y, w, h],
    (x, y, w, h) => [y, x, h, w],
    (x, y, w, h) => [h - 1 - y, w - 1 - x, h, w],
  ];
  let best = null;
  for (const t of transforms) {
    const [, , w2, h2] = t(0, 0, def.w, def.h);
    const idx = ([x, y]) => {
      const [x2, y2] = t(x, y, def.w, def.h);
      return y2 * w2 + x2;
    };
    const walls = def.walls.map(idx).sort((a, b) => a - b);
    const byColor = new Map();
    for (const [x, y, c] of def.dots) {
      if (!byColor.has(c)) byColor.set(c, []);
      byColor.get(c).push(idx([x, y]));
    }
    const dotGroups = [...byColor.values()]
      .map((g) => g.sort((a, b) => a - b).join('.'))
      .sort();
    const sig = `${w2}x${h2}|${walls.join(',')}|${dotGroups.join(';')}`;
    if (best === null || sig < best) best = sig;
  }
  return best;
}

/**
 * Half-board model of a mirror level for the solver: one colour per
 * non-self symmetry pair, taken from whichever side that colour's dots
 * live on and mapped into half coordinates. A paired strand can never
 * cross the axis (the two cells flanking it are mirror images, so a
 * crossing strand would contain a cell and its own reflection, which its
 * disjoint twin would also have to contain), so completions of this half
 * board are exactly the symmetric completions of the full board. The
 * self-paired axis strand, when present, is the straight axis line and
 * is not part of the half board.
 */
function halfBoardState(def) {
  const vertical = def.symmetry.axis === 'vertical';
  const across = Math.floor((vertical ? def.w : def.h) / 2);
  const along = vertical ? def.h : def.w;
  const toHalf = ([x, y]) => (vertical ? [x, y] : [y, x]);
  const pairs = def.symmetry.pairs.filter(([a, b]) => a !== b);
  const walls = new Uint8Array(across * along);
  for (const wall of def.walls) {
    const [u, v] = toHalf(wall);
    if (u < across) walls[v * across + u] = 1;
  }
  const dots = new Int16Array(across * along).fill(-1);
  const dotCells = pairs.map(([a], ci) => {
    const ds = def.dots.filter((d) => d[2] === a).map((d) => {
      let [u, v] = toHalf(d);
      if (u >= across) u = (vertical ? def.w : def.h) - 1 - u;
      return v * across + u;
    });
    for (const d of ds) dots[d] = ci;
    return ds;
  });
  return {
    w: across,
    h: along,
    colors: pairs.length,
    walls,
    dots,
    dotCells,
    strands: pairs.map(() => []),
  };
}

function dragPath(state, coords) {
  const start = cellIndex(state.w, coords[0][0], coords[0][1]);
  const pressed = pressCell(state, start);
  assert.equal(pressed.ok, true);
  const results = [];
  for (let i = 1; i < coords.length; i++) {
    const cell = cellIndex(state.w, coords[i][0], coords[i][1]);
    results.push(dragTo(state, cell));
  }
  return results;
}

test('grid-space reflection math handles vertical and horizontal axes on odd and even grids', () => {
  // Even width 4: axis between columns 1 and 2 => position 1.5, doublePos = 3
  const vEven = normalizeSymmetry({ axis: 'vertical', position: 1.5, variant: 'full', pairs: [[0, 1]] }, 4, 4);
  assert.equal(vEven.doublePos, 3);
  assert.deepEqual(reflectXY(4, 4, 0, 2, vEven), { x: 3, y: 2, valid: true, index: cellIndex(4, 3, 2) });
  assert.deepEqual(reflectXY(4, 4, 1, 0, vEven), { x: 2, y: 0, valid: true, index: cellIndex(4, 2, 0) });

  // Odd width 5: integer axis at column 2 => position 2, doublePos = 4
  const vOdd = normalizeSymmetry({ axis: 'vertical', position: 2, variant: 'combined', pairs: [[0, 1], [2, 2]] }, 5, 4);
  assert.equal(vOdd.doublePos, 4);
  assert.equal(isOnMirrorAxis(5, 4, cellIndex(5, 2, 1), vOdd), true);
  assert.equal(isOnMirrorAxis(5, 4, cellIndex(5, 1, 1), vOdd), false);
  assert.equal(reflectCell(5, 4, cellIndex(5, 0, 3), vOdd), cellIndex(5, 4, 3));

  // Even height 4: horizontal axis between rows 1 and 2 => position 1.5
  const hEven = normalizeSymmetry({ axis: 'horizontal', position: 1.5, variant: 'full', pairs: [[0, 1]] }, 5, 4);
  assert.deepEqual(reflectXY(5, 4, 3, 0, hEven), { x: 3, y: 3, valid: true, index: cellIndex(5, 3, 3) });

  // Odd height 5: horizontal axis at row 2 => position 2
  const hOdd = normalizeSymmetry({ axis: 'horizontal', position: 2, variant: 'combined', pairs: [[0, 0]] }, 4, 5);
  assert.equal(isOnMirrorAxis(4, 5, cellIndex(4, 1, 2), hOdd), true);
  assert.equal(reflectCell(4, 5, cellIndex(4, 1, 0), hOdd), cellIndex(4, 1, 4));
});

test('reflection fails loudly when a path goes out of bounds', () => {
  // Off-center axis at column 1 on width 5: column 4 reflects to -2 (invalid).
  const offCenter = normalizeSymmetry({ axis: 'vertical', position: 1, variant: 'full', pairs: [[0, 1]] }, 5, 3);
  assert.ok(offCenter);
  const res = reflectPath(5, 3, [cellIndex(5, 2, 0), cellIndex(5, 3, 0), cellIndex(5, 4, 0)], offCenter);
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'mirror-bounds');
  assert.equal(res.at, cellIndex(5, 3, 0));
  assert.deepEqual(res.path, []);
});

test('normalizeSymmetry rejects invalid axes, variants, non-half-integers, and out-of-range positions', () => {
  assert.equal(normalizeSymmetry(null, 4, 4), null);
  assert.equal(normalizeSymmetry({ axis: 'diagonal', position: 1.5, variant: 'full', pairs: [] }, 4, 4), null);
  assert.equal(normalizeSymmetry({ axis: 'vertical', position: 1.5, variant: 'bogus', pairs: [] }, 4, 4), null);
  assert.equal(normalizeSymmetry({ axis: 'vertical', position: 1.25, variant: 'full', pairs: [] }, 4, 4), null);
  assert.equal(normalizeSymmetry({ axis: 'vertical', position: 5, variant: 'full', pairs: [] }, 4, 4), null);
});

test('all mirror levels (at least 24) are structurally valid, distinct from campaign, and solved only by valid mirrored paths', () => {
  assert.equal(MIRROR_VARIANTS.length, 3);
  assert.ok(MIRROR_LEVELS.length >= 24, `mirror pack should have at least 24 levels, has ${MIRROR_LEVELS.length}`);

  const campaignIds = new Set(LEVELS.map((l) => l.id));
  for (const variant of MIRROR_VARIANTS) {
    const count = MIRROR_LEVELS.filter((def) => def.symmetry?.variant === variant.id).length;
    assert.ok(count >= 6, `variant ${variant.id} should have at least 6 levels, has ${count}`);
  }

  for (const def of MIRROR_LEVELS) {
    assert.equal(campaignIds.has(def.id), false, `${def.id} must stay separate from campaign levels`);
    const level = normalizeLevel(def);
    assert.ok(level.symmetry, `${def.id} must carry normalized symmetry`);
    assert.deepEqual(validateLevel(level), [], `${def.id} failed base validateLevel`);
    assert.deepEqual(validateMirrorLevel(level), [], `${def.id} failed validateMirrorLevel`);

    const state = createState(level);
    // Empty/initial board must not already be solved.
    assert.equal(checkSolved(state).solved, false, `${def.id} must not start solved`);

    // Apply authored solution and confirm checkSolved passes with valid symmetry.
    state.strands = level.solution.map((seg) => seg.slice());
    state.occupancy.fill(-1);
    for (let c = 0; c < state.colors; c++) {
      for (const cell of state.strands[c]) {
        assert.equal(state.occupancy[cell], -1, `${def.id} duplicate cell occupancy at ${cell}`);
        state.occupancy[cell] = c;
      }
    }
    const check = checkSolved(state);
    assert.equal(check.solved, true, `${def.id} authored solution should solve`);
    assert.equal(check.symmetryValid, true);
    assert.deepEqual(check.symmetryViolations, []);
  }
});

test('mirror pack keeps the original 9 ids, has no duplicate puzzles, and every level is solver-unique and drag-solvable', () => {
  // Progress is stored by id, so the original nine must never disappear or be renamed.
  const originalIds = [
    'm-full-01', 'm-full-02', 'm-full-03',
    'm-half-01', 'm-half-02', 'm-half-03',
    'm-comb-01', 'm-comb-02', 'm-comb-03',
  ];
  const ids = MIRROR_LEVELS.map((def) => def.id);
  for (const id of originalIds) assert.ok(ids.includes(id), `original mirror level ${id} is missing`);
  assert.equal(new Set(ids).size, ids.length, 'mirror level ids must be unique');
  assert.equal(new Set(MIRROR_LEVELS.map((def) => def.name.fa)).size, ids.length, 'fa names must be unique');
  assert.equal(new Set(MIRROR_LEVELS.map((def) => def.name.en)).size, ids.length, 'en names must be unique');

  // No two levels may be the same puzzle, even rotated or reflected.
  const signatures = new Map();
  for (const def of MIRROR_LEVELS) {
    const sig = canonicalSignature(def);
    assert.equal(signatures.has(sig), false, `${def.id} duplicates ${signatures.get(sig)} up to symmetry`);
    signatures.set(sig, def.id);
  }

  for (const def of MIRROR_LEVELS) {
    assert.ok(def.name.fa && def.name.en, `${def.id} needs fa/en names`);
    assert.equal(def.variant, def.symmetry.variant, `${def.id} variant fields disagree`);
    assert.ok(Number.isInteger(def.difficulty) && def.difficulty >= 1 && def.difficulty <= 5,
      `${def.id} difficulty out of range`);
    // The mirror axis always bisects the board.
    const axisDim = def.symmetry.axis === 'vertical' ? def.w : def.h;
    assert.equal(def.symmetry.position, (axisDim - 1) / 2, `${def.id} axis is not centered`);

    // Variant semantics: complete-half inlays exactly the first strand;
    // full and combined start from an empty board.
    if (def.variant === 'complete-half') {
      assert.deepEqual(Object.keys(def.prefill), ['0'], `${def.id} should prefill only colour 0`);
      assert.deepEqual(def.prefill[0], def.solution[0], `${def.id} prefill must be the authored first strand`);
    } else {
      assert.deepEqual(def.prefill, {}, `${def.id} should start empty`);
    }

    // Solver-validated: exactly one completion of the half board, i.e.
    // exactly one symmetric solution (see halfBoardState).
    const { count, exhausted } = countCompletions(halfBoardState(def), 2, 2_000_000);
    assert.equal(exhausted, true, `${def.id} uniqueness search hit the node cap`);
    assert.equal(count, 1, `${def.id} should have a unique symmetric solution, solver found ${count}`);

    // Playable through the real state machine, not just by assigning the
    // authored solution: drag each strand the player is responsible for
    // (in full symmetry the twin is auto-mirrored) and reach a solved board.
    const level = normalizeLevel(def);
    const state = createState(level);
    const toDraw = def.variant === 'full'
      ? def.symmetry.pairs.map(([a]) => a)
      : def.solution.map((_, c) => c).filter((c) => !(def.prefill[c]?.length));
    for (const c of toDraw) {
      const results = dragPath(state, def.solution[c]);
      assert.ok(results.every((r) => r.ok), `${def.id} colour ${c} drag was rejected`);
      endStroke(state);
    }
    const check = checkSolved(state);
    assert.equal(check.solved, true, `${def.id} should be solved after dragging its strands`);
    assert.equal(check.symmetryValid, true, `${def.id} dragged board must be symmetric`);
  }
});

test('full symmetry variant live-mirrors extension, retrace, undo, redo, and reset atomically', () => {
  const def = MIRROR_LEVELS.find((l) => l.id === 'm-full-01');
  const level = normalizeLevel(def);
  const state = createState(level);

  // Drag only strand 0 along its solution path; strand 1 must mirror live automatically.
  const coords0 = def.solution[0];
  const results = dragPath(state, coords0);
  assert.ok(results.every((r) => r.ok && r.mirrored));
  assert.deepEqual(state.strands[0], level.solution[0]);
  assert.deepEqual(state.strands[1], level.solution[1]);
  assert.equal(checkSolved(state).solved, true);
  endStroke(state);

  // Undo restores both twin strands atomically.
  assert.equal(undo(state), true);
  assert.deepEqual(state.strands[0], []);
  assert.deepEqual(state.strands[1], []);
  assert.equal(checkSolved(state).solved, false);

  // Redo restores both twin strands atomically.
  assert.equal(redo(state), true);
  assert.deepEqual(state.strands[0], level.solution[0]);
  assert.deepEqual(state.strands[1], level.solution[1]);

  // Reset clears both twin strands atomically.
  resetStrands(state);
  assert.deepEqual(state.strands[0], []);
  assert.deepEqual(state.strands[1], []);

  // Retrace pulls back both strands symmetrically.
  dragPath(state, [coords0[0], coords0[1], coords0[2]]);
  const lenBefore = state.strands[0].length;
  const retraceRes = dragTo(state, cellIndex(state.w, coords0[1][0], coords0[1][1]));
  assert.equal(retraceRes.ok, true);
  assert.equal(retraceRes.retrace, true);
  assert.equal(retraceRes.mirrored, true);
  assert.equal(state.strands[0].length, lenBefore - 1);
  assert.equal(state.strands[1].length, lenBefore - 1);
  assert.equal(areStrandsMirrored(state.w, state.h, state.strands[0], state.strands[1], state.symmetry).ok, true);
});

test('full symmetry rejects mirror collisions, mirror walls, mirror dots, and mirror bounds without mutating state', () => {
  // 1) Mirror collision on axis cell (odd width 3, axis at col 1)
  const collideLevel = normalizeLevel({
    id: 'test-collide',
    w: 3,
    h: 2,
    colors: 2,
    walls: [],
    dots: [[0, 0, 0], [0, 1, 0], [2, 0, 1], [2, 1, 1]],
    solution: [[[0, 0], [0, 1]], [[2, 0], [2, 1]]],
    symmetry: { axis: 'vertical', position: 1, variant: 'full', pairs: [[0, 1]] },
  });
  const s1 = createState(collideLevel);
  pressCell(s1, cellIndex(3, 0, 0));
  const hitAxis = dragTo(s1, cellIndex(3, 1, 0));
  assert.equal(hitAxis.ok, false);
  assert.equal(hitAxis.reason, 'mirror-collision');
  assert.deepEqual(s1.strands[0], [cellIndex(3, 0, 0)]);
  assert.deepEqual(s1.strands[1], [cellIndex(3, 2, 0)]);

  // 2) Mirror wall rejection (primary cell is open, reflected cell is wall)
  const wallLevel = normalizeLevel({
    id: 'test-mwall',
    w: 4,
    h: 2,
    colors: 2,
    walls: [[2, 0]],
    dots: [[0, 0, 0], [0, 1, 0], [3, 0, 1], [3, 1, 1]],
    solution: [[[0, 0], [0, 1]], [[3, 0], [3, 1]]],
    symmetry: { axis: 'vertical', position: 1.5, variant: 'full', pairs: [[0, 1]] },
  });
  const s2 = createState(wallLevel);
  pressCell(s2, cellIndex(4, 0, 0));
  const hitWall = dragTo(s2, cellIndex(4, 1, 0));
  assert.equal(hitWall.ok, false);
  assert.equal(hitWall.reason, 'mirror-wall');
  assert.equal(s2.sealed, true);
  assert.deepEqual(s2.strands[0], [cellIndex(4, 0, 0)]);
  assert.deepEqual(s2.strands[1], [cellIndex(4, 3, 0)]);

  // 3) Mirror out-of-bounds rejection
  const boundsLevel = normalizeLevel({
    id: 'test-mbounds',
    w: 4,
    h: 2,
    colors: 2,
    walls: [],
    dots: [[1, 0, 0], [1, 1, 0], [3, 0, 1], [3, 1, 1]],
    solution: [[[1, 0], [1, 1]], [[3, 0], [3, 1]]],
    symmetry: { axis: 'vertical', position: 2, variant: 'full', pairs: [[0, 1]] },
  });
  const s3 = createState(boundsLevel);
  pressCell(s3, cellIndex(4, 1, 0));
  const hitBounds = dragTo(s3, cellIndex(4, 0, 0));
  assert.equal(hitBounds.ok, false);
  assert.equal(hitBounds.reason, 'mirror-bounds');
  assert.deepEqual(s3.strands[0], [cellIndex(4, 1, 0)]);
  assert.deepEqual(s3.strands[1], [cellIndex(4, 3, 0)]);

  // 4) Mirror dot rejection (reflected cell holds a dot belonging to a different colour)
  const dotLevel = normalizeLevel({
    id: 'test-mdot',
    w: 4,
    h: 2,
    colors: 3,
    walls: [],
    dots: [[0, 0, 0], [0, 1, 0], [3, 0, 1], [3, 1, 1], [2, 0, 2], [2, 1, 2]],
    solution: [[[0, 0], [0, 1]], [[3, 0], [3, 1]], [[2, 0], [2, 1]]],
    symmetry: { axis: 'vertical', position: 1.5, variant: 'full', pairs: [[0, 1], [2, 2]] },
  });
  const s4 = createState(dotLevel);
  pressCell(s4, cellIndex(4, 0, 0));
  const hitDot = dragTo(s4, cellIndex(4, 1, 0));
  assert.equal(hitDot.ok, false);
  assert.equal(hitDot.reason, 'mirror-dot');
  assert.deepEqual(s4.strands[0], [cellIndex(4, 0, 0)]);
  assert.deepEqual(s4.strands[1], [cellIndex(4, 3, 0)]);
});

test('complete-half and combined variants fail checkSolved when board is filled without mirror symmetry', () => {
  const halfDef = MIRROR_LEVELS.find((l) => l.id === 'm-half-01');
  const halfLevel = normalizeLevel(halfDef);
  const state = createState(halfLevel);

  // Fill every cell and connect strand 1's dots, but deliberately break mirror shape vs prefilled strand 0.
  const prefillCells = halfLevel.prefill[0];
  assert.ok(prefillCells.length > 0);
  state.strands[0] = prefillCells.slice();
  // Swap two interior vertical columns on the right half so connectivity works but reflection fails.
  const wrongRight = [
    cellIndex(4, 3, 0),
    cellIndex(4, 2, 0),
    cellIndex(4, 2, 1),
    cellIndex(4, 3, 1),
    cellIndex(4, 3, 2),
    cellIndex(4, 2, 2),
    cellIndex(4, 2, 3),
    cellIndex(4, 3, 3),
  ];
  state.strands[1] = wrongRight;
  state.occupancy.fill(-1);
  for (let c = 0; c < state.colors; c++) {
    for (const cell of state.strands[c]) state.occupancy[cell] = c;
  }
  const symCheck = validateBoardSymmetry(state);
  assert.equal(symCheck.valid, false);
  assert.ok(symCheck.violations.length > 0);

  const solvedCheck = checkSolved(state);
  assert.equal(solvedCheck.solved, false);
  assert.deepEqual(solvedCheck.incomplete, []);
  assert.deepEqual(solvedCheck.empty, []);
  assert.equal(solvedCheck.symmetryValid, false);
  assert.ok(solvedCheck.symmetryViolations.length > 0);
});

test('non-mirror levels are unaffected and keep original checkSolved response shape', () => {
  const campaignLevel = normalizeLevel(LEVELS[0]);
  assert.equal(campaignLevel.symmetry, null);
  const state = createState(campaignLevel);
  assert.equal(state.symmetry, null);
  const res = checkSolved(state);
  assert.equal('symmetryValid' in res, false);
  assert.equal('symmetryViolations' in res, false);
});

test('store keeps mirror progress isolated from campaign XP and validates schema-1 backups', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  assert.equal(store.getSetting('symmetryIntroSeen', false), false);
  store.setSetting('symmetryIntroSeen', true);

  const xpBefore = store.playerProfile().xp;
  const levelsBefore = store.totals(LEVELS.length).done;
  const rec = store.recordMirror('m-full-01', { time: 12000, moves: 7, stars: 3 });
  assert.equal(rec.firstCompletion, true);
  assert.equal(rec.newBest, true);
  assert.equal(store.isMirrorDone('m-full-01'), true);
  assert.equal(store.mirrorResult('m-full-01').stars, 3);
  assert.equal(store.playerProfile().xp, xpBefore);
  assert.equal(store.totals(LEVELS.length).done, levelsBefore);

  // Backup round-trip preserves mirror progress & symmetryIntroSeen.
  const exported = store.exportData();
  const other = createStore(memoryStorage());
  assert.equal(other.importData(exported), true);
  assert.equal(other.isMirrorDone('m-full-01'), true);
  assert.equal(other.getSetting('symmetryIntroSeen', false), true);

  // Legacy schema-1 backup without mirror or symmetryIntroSeen still imports cleanly.
  const legacy = store.exportData();
  delete legacy.progress.mirror;
  delete legacy.settings.symmetryIntroSeen;
  const legacyStore = createStore(memoryStorage());
  assert.equal(legacyStore.importData(legacy), true);
  assert.equal(legacyStore.isMirrorDone('m-full-01'), false);
  assert.equal(legacyStore.getSetting('symmetryIntroSeen', false), false);

  // Invalid mirror progress or intro flag is rejected.
  const bad = store.exportData();
  bad.progress.mirror['m-full-01'].stars = 9;
  assert.equal(legacyStore.importData(bad), false);
  const badIntro = store.exportData();
  badIntro.settings.symmetryIntroSeen = 'yes';
  assert.equal(legacyStore.importData(badIntro), false);
});

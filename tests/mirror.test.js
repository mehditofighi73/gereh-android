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

test('all 9 introductory mirror levels are structurally valid, distinct from campaign, and solved only by valid mirrored paths', () => {
  assert.equal(MIRROR_VARIANTS.length, 3);
  assert.equal(MIRROR_LEVELS.length, 9);

  const campaignIds = new Set(LEVELS.map((l) => l.id));
  for (const variant of MIRROR_VARIANTS) {
    const count = MIRROR_LEVELS.filter((def) => def.symmetry?.variant === variant.id).length;
    assert.ok(count >= 3, `variant ${variant.id} should have at least 3 levels`);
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

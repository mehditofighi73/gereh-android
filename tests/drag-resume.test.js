import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLevel } from '../src/core/level.js';
import { createState, pressCell, dragTo, endStroke, reopenStroke } from '../src/core/state.js';

function wallState() {
  const level = normalizeLevel({
    id: 'wall-resume',
    w: 3,
    h: 2,
    colors: 1,
    walls: [[1, 0]],
    dots: [[0, 0, 0], [2, 1, 0]],
    solution: [[[0, 0], [0, 1], [1, 1], [2, 1], [2, 0]]],
    prefill: {},
  });
  return createState(level);
}

test('a first wall collision commits the stroke start and permits an alternate neighbour', () => {
  const state = wallState();
  assert.equal(pressCell(state, 0).ok, true);
  assert.deepEqual(dragTo(state, 1), { ok: false, reason: 'wall' });
  assert.deepEqual(state.strands[0], [0]);
  assert.equal(state.sealed, true);
  assert.equal(state.sealedTip, 0);
  assert.equal(reopenStroke(state, 3), true);
  assert.deepEqual(dragTo(state, 3), { ok: true });
  assert.deepEqual(state.strands[0], [0, 3]);
  assert.equal(state.sealed, false);
});

test('a sealed stroke cannot skip a cell, accept a wall, or reopen from a non-neighbour', () => {
  const state = wallState();
  pressCell(state, 0);
  assert.equal(dragTo(state, 1).reason, 'wall');
  assert.equal(reopenStroke(state, 4), false);
  assert.deepEqual(dragTo(state, 4), { ok: false, reason: 'sealed' });
  assert.equal(reopenStroke(state, 1), false);
  assert.deepEqual(state.strands[0], [0]);
  assert.equal(reopenStroke(state, 3), true);
  assert.equal(dragTo(state, 3).ok, true);
  assert.deepEqual(state.strands[0], [0, 3]);
});

test('ending a stroke clears its wall seal and the next stroke starts cleanly', () => {
  const state = wallState();
  pressCell(state, 0);
  dragTo(state, 1);
  assert.equal(state.sealed, true);
  endStroke(state);
  assert.equal(state.sealed, false);
  assert.equal(state.sealedTip, null);
  assert.equal(state.pending, null);
  assert.equal(pressCell(state, 0).ok, true);
  assert.equal(state.sealed, false);
});

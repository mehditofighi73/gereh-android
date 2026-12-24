import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLevel } from '../src/core/level.js';
import { createState, pressCell, dragTo, endStroke, resetStrands } from '../src/core/state.js';

function lineState() {
  const level = normalizeLevel({
    id: 'line-retrace',
    w: 3,
    h: 1,
    colors: 1,
    walls: [],
    dots: [[0, 0, 0], [2, 0, 0]],
    solution: [[[0, 0], [1, 0], [2, 0]]],
    prefill: {},
  });
  return createState(level);
}

test('restarting a completed strand from its far dot releases old occupancy', () => {
  const state = lineState();
  assert.equal(pressCell(state, 0).ok, true);
  assert.equal(dragTo(state, 1).ok, true);
  assert.equal(dragTo(state, 2).ok, true);
  endStroke(state);
  assert.deepEqual(state.strands[0], [0, 1, 2]);

  assert.equal(pressCell(state, 2).ok, true);
  assert.deepEqual(dragTo(state, 1), { ok: true });
  assert.deepEqual(state.strands[0], [2, 1]);
  assert.equal(state.occupancy[0], -1);
});

test('restarting from the middle can retrace the previous prefix', () => {
  const state = lineState();
  assert.equal(pressCell(state, 0).ok, true);
  assert.equal(dragTo(state, 1).ok, true);
  assert.equal(dragTo(state, 2).ok, true);
  endStroke(state);

  assert.equal(pressCell(state, 1).ok, true);
  assert.deepEqual(dragTo(state, 0), { ok: true, retrace: true });
  assert.deepEqual(state.strands[0], [0]);
  assert.equal(state.occupancy[1], -1);
});

test('resetStrands clears sealed and sealedTip flags', () => {
  const state = lineState();
  state.sealed = true;
  state.sealedTip = 1;
  resetStrands(state);
  assert.equal(state.sealed, false);
  assert.equal(state.sealedTip, null);
});

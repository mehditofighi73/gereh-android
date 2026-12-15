import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLevel } from '../src/core/level.js';
import { createState, applyStrandCompletion, undo } from '../src/core/state.js';

function lineState() {
  const level = normalizeLevel({
    id: 'knowledge-line',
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

test('knowledge completion fills one full valid knot and remains undoable', () => {
  const state = lineState();
  assert.equal(applyStrandCompletion(state, 0, [0, 1, 2]), true);
  assert.deepEqual(state.strands[0], [0, 1, 2]);
  assert.equal(state.moves, 2);
  assert.equal(state.occupancy[2], 0);
  assert.equal(undo(state), true);
  assert.deepEqual(state.strands[0], []);
  assert.equal(state.moves, 0);
});

test('knowledge completion appends to a compatible partial strand', () => {
  const state = lineState();
  state.strands[0] = [0, 1];
  state.occupancy[0] = 0;
  state.occupancy[1] = 0;
  assert.equal(applyStrandCompletion(state, 0, [2]), true);
  assert.deepEqual(state.strands[0], [0, 1, 2]);
});

test('knowledge completion rejects invalid paths without mutating the board', () => {
  const state = lineState();
  assert.equal(applyStrandCompletion(state, 0, [0, 2]), false);
  assert.deepEqual(state.strands[0], []);
  assert.equal(state.moves, 0);
});

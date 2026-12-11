import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLevel } from '../src/core/level.js';
import { createState, rebuildOccupancy } from '../src/core/state.js';
import { selectHintTarget } from '../src/core/hint.js';

function hintState() {
  const level = normalizeLevel({
    id: 'hint-selection',
    w: 3,
    h: 2,
    colors: 2,
    walls: [],
    dots: [[0, 0, 0], [2, 0, 0], [0, 1, 1], [2, 1, 1]],
    solution: [
      [[0, 0], [1, 0], [2, 0]],
      [[0, 1], [1, 1], [2, 1]],
    ],
    prefill: {},
  });
  return { level, state: createState(level) };
}

test('hint selection skips completed colours and targets an unfinished strand', () => {
  const { level, state } = hintState();
  state.strands[0] = [0, 1, 2];
  rebuildOccupancy(state);

  const hint = selectHintTarget(state, level.solution, 2);
  assert.deepEqual(hint, {
    color: 1,
    cells: [3, 4],
    drawn: 0,
    incompatible: false,
  });
});

test('hint selection highlights the full incompatible strand before suggesting another colour', () => {
  const { level, state } = hintState();
  state.strands[0] = [0, 4];
  rebuildOccupancy(state);

  const hint = selectHintTarget(state, level.solution, 1);
  assert.deepEqual(hint, {
    color: 0,
    cells: [0, 4],
    incompatible: true,
  });
});

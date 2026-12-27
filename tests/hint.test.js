import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLevel } from '../src/core/level.js';
import { createState, rebuildOccupancy } from '../src/core/state.js';
import { selectHintTarget, capStarsForHints } from '../src/core/hint.js';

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

import { resolveHint } from '../src/core/hint.js';

function snakeLevel() {
  const level = normalizeLevel({
    id: 'hint-snake',
    w: 3,
    h: 3,
    colors: 1,
    walls: [],
    dots: [[0, 0, 0], [2, 2, 0]],
    solution: [[[0, 0], [1, 0], [2, 0], [2, 1], [1, 1], [0, 1], [0, 2], [1, 2], [2, 2]]],
    prefill: {},
  });
  return { level, state: createState(level) };
}

test('resolveHint follows the authored solution while the drawn line agrees with it', () => {
  const { level, state } = snakeLevel();
  state.strands[0] = [0, 1];
  rebuildOccupancy(state);
  assert.deepEqual(resolveHint(state, level.solution, 2), { kind: 'next', color: 0, cells: [2, 5] });
});

test('resolveHint accepts a valid alternative route instead of calling it a mistake', () => {
  const { level, state } = snakeLevel();
  state.strands[0] = [0, 3, 6]; // different from the authored row-by-row route, but still solvable
  rebuildOccupancy(state);
  const hint = resolveHint(state, level.solution, 1);
  assert.equal(hint.kind, 'next');
  assert.deepEqual(hint.cells, [7]);
});

test('resolveHint also works from the other end of a strand', () => {
  const { level, state } = snakeLevel();
  state.strands[0] = [8, 7]; // drawn from the far dot
  rebuildOccupancy(state);
  const hint = resolveHint(state, level.solution, 1);
  assert.equal(hint.kind, 'next');
  assert.deepEqual(hint.cells, [6]);
});

test('resolveHint outlines the strand that blocks the solution', () => {
  const { level, state } = hintState();
  state.strands[0] = [0, 1, 4]; // walks into the lower row and cannot reach its second dot
  rebuildOccupancy(state);
  assert.deepEqual(resolveHint(state, level.solution, 1), { kind: 'conflict', color: 0, cells: [0, 1, 4] });
});

test('resolveHint has nothing to suggest on a solved board', () => {
  const { level, state } = hintState();
  state.strands[0] = [0, 1, 2];
  state.strands[1] = [3, 4, 5];
  rebuildOccupancy(state);
  assert.equal(resolveHint(state, level.solution, 1), null);
});

test('capStarsForHints caps a hinted attempt at two stars only', () => {
  assert.equal(capStarsForHints(3, 0), 3);
  assert.equal(capStarsForHints(3, 1), 2);
  assert.equal(capStarsForHints(3, 5), 2);
  assert.equal(capStarsForHints(2, 1), 2);
  assert.equal(capStarsForHints(1, 1), 1);
});

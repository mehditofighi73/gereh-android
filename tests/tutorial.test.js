import test from 'node:test';
import assert from 'node:assert/strict';
import { createTutorialLevel, getTutorialStage } from '../src/core/tutorial.js';
import { normalizeLevel, validateLevel } from '../src/core/level.js';
import { createState, pressCell, dragTo, endStroke, undo } from '../src/core/state.js';
import { checkSolved } from '../src/core/validate.js';

test('tutorial board is a valid 4x4 two-colour full-coverage puzzle', () => {
  const level = normalizeLevel(createTutorialLevel());
  assert.deepEqual(validateLevel(level), []);
  assert.equal(level.w, 4);
  assert.equal(level.h, 4);
  assert.equal(level.colors, 2);
});

test('tutorial advances only after each matching strand is fully connected', () => {
  const state = createState(normalizeLevel(createTutorialLevel()));
  assert.equal(getTutorialStage(state), 1);

  assert.equal(pressCell(state, 0).ok, true);
  for (const cell of [1, 2, 3, 7, 6, 5, 4]) assert.equal(dragTo(state, cell).ok, true);
  endStroke(state);
  assert.equal(getTutorialStage(state), 2);
  assert.equal(checkSolved(state).solved, false);

  assert.equal(pressCell(state, 8).ok, true);
  for (const cell of [9, 10, 11, 15, 14, 13, 12]) assert.equal(dragTo(state, cell).ok, true);
  endStroke(state);
  assert.equal(getTutorialStage(state), 3);
  assert.equal(checkSolved(state).solved, true);
});

test('tutorial does not advance for a long strand that misses its matching endpoint', () => {
  const state = {
    strands: [[0, 1, 2, 3, 7, 6, 5, 9], []],
    dotCells: [[0, 4], [8, 12]],
  };
  assert.equal(getTutorialStage(state), 1);
});

test('undoing a completed first strand returns the tutorial to its first stage', () => {
  const state = createState(normalizeLevel(createTutorialLevel()));
  pressCell(state, 0);
  for (const cell of [1, 2, 3, 7, 6, 5, 4]) dragTo(state, cell);
  endStroke(state);
  assert.equal(getTutorialStage(state), 2);
  assert.equal(undo(state), true);
  assert.equal(getTutorialStage(state), 1);
});

test('tutorial remains on the final lesson until every board cell is covered', () => {
  const state = {
    strands: [[0, 4], [8, 12]],
    dotCells: [[0, 4], [8, 12]],
    occupancy: new Int16Array(16).fill(-1),
  };
  assert.equal(getTutorialStage(state), 2);
});

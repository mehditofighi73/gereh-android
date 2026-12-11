import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/data/levels.js';
import { normalizeLevel } from '../src/core/level.js';
import { createState, rebuildOccupancy } from '../src/core/state.js';
import { checkSolved } from '../src/core/validate.js';
import { countCompletions, searchCompletions } from '../src/core/solver.js';

function stateFor(def) {
  return createState(normalizeLevel(def));
}

function snake3x3() {
  return {
    id: 'snake',
    w: 3,
    h: 3,
    colors: 1,
    walls: [],
    dots: [[0, 0, 0], [2, 2, 0]],
    solution: [[[0, 0], [1, 0], [2, 0], [2, 1], [1, 1], [0, 1], [0, 2], [1, 2], [2, 2]]],
    prefill: {},
  };
}

test('every campaign level can be solved from an empty board, and the result passes the real validator', () => {
  for (const def of LEVELS) {
    const state = stateFor(def);
    const { solutions, exhausted } = searchCompletions(state, { limit: 1, nodeCap: 5_000_000 });
    assert.equal(solutions.length, 1, `${def.id} has no completion (exhausted=${exhausted})`);
    state.strands = solutions[0].map((s) => s.slice());
    rebuildOccupancy(state);
    assert.equal(checkSolved(state).solved, true, `${def.id}: solver output is not a solved board`);
  }
});

test('a level with a single valid colouring is reported as unique', () => {
  const state = stateFor({
    id: 'two-rows',
    w: 3,
    h: 2,
    colors: 2,
    walls: [],
    dots: [[0, 0, 0], [2, 0, 0], [0, 1, 1], [2, 1, 1]],
    solution: [[[0, 0], [1, 0], [2, 0]], [[0, 1], [1, 1], [2, 1]]],
    prefill: {},
  });
  assert.deepEqual(countCompletions(state, 3), { count: 1, exhausted: true });
});

test('a level whose colours can be arranged in more than one way is reported as having several solutions', () => {
  const def = LEVELS.find((level) => level.id === 'c2-01');
  assert.equal(countCompletions(stateFor(def), 2).count, 2);
});

test('completions keep the strands that are already drawn', () => {
  const state = stateFor(snake3x3());
  state.strands[0] = [0, 3, 6]; // a column-first route
  rebuildOccupancy(state);
  const { solutions } = searchCompletions(state, { limit: 1 });
  assert.equal(solutions.length, 1);
  assert.deepEqual(solutions[0][0].slice(0, 3), [0, 3, 6]);
  assert.equal(solutions[0][0].length, 9);
});

test('drawn strands that make the board unsolvable are proven to have no completion', () => {
  const state = stateFor({
    id: 'two-rows',
    w: 3,
    h: 2,
    colors: 2,
    walls: [],
    dots: [[0, 0, 0], [2, 0, 0], [0, 1, 1], [2, 1, 1]],
    solution: [[[0, 0], [1, 0], [2, 0]], [[0, 1], [1, 1], [2, 1]]],
    prefill: {},
  });
  state.strands[0] = [0, 1, 4]; // dives into the middle of the lower row
  rebuildOccupancy(state);
  const result = searchCompletions(state, { limit: 1 });
  assert.equal(result.solutions.length, 0);
  assert.equal(result.exhausted, true);
});

test('the search stops at its node budget and says it did not finish', () => {
  const state = stateFor(LEVELS[LEVELS.length - 1]);
  const result = searchCompletions(state, { limit: 1000, nodeCap: 10 });
  assert.equal(result.exhausted, false);
});

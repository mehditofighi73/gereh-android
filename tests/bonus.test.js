import test from 'node:test';
import assert from 'node:assert/strict';
import { createBonusLevel, validateBonusLevel } from '../src/core/bonus.js';
import { normalizeLevel, validateLevel } from '../src/core/level.js';
import { createState, rebuildOccupancy } from '../src/core/state.js';
import { checkSolved } from '../src/core/validate.js';

test('the Hidden Knot is a valid, fully-covering five-colour bonus board', () => {
  const definition = createBonusLevel();
  const level = normalizeLevel(definition);
  assert.equal(level.id, 'bonus-knot');
  assert.equal(level.w, 7);
  assert.equal(level.h, 7);
  assert.equal(level.colors, 5);
  assert.deepEqual(validateLevel(level), []);
  assert.deepEqual(validateBonusLevel(), []);
  assert.equal(level.dotCells.filter((dots) => dots.length === 3).length, 2);
  assert.equal(level.prefill[4].length, 2);
});

test('the stored bonus solution satisfies the exact runtime win condition', () => {
  const level = normalizeLevel(createBonusLevel());
  const state = createState(level);
  state.strands = level.solution.map((strand) => strand.slice());
  rebuildOccupancy(state);
  assert.equal(checkSolved(state).solved, true);
});

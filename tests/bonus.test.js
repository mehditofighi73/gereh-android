import test from 'node:test';
import assert from 'node:assert/strict';
import { createBonusLevel, validateBonusLevel } from '../src/core/bonus.js';
import { normalizeLevel, validateLevel } from '../src/core/level.js';
import { createState, rebuildOccupancy } from '../src/core/state.js';
import { checkSolved } from '../src/core/validate.js';
import { launchBonusGame } from '../src/core/bonus-launch.js';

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


test('launching the Hidden Knot closes the profile modal before entering the game', async () => {
  const events = [];
  const bonusLevel = { id: 'bonus-knot' };

  const launched = launchBonusGame({
    xp: 500,
    closeModal: () => events.push('close-modal'),
    startLevel: (index, mode, level) => {
      events.push('start-game');
      assert.equal(index, -1);
      assert.equal(mode, 'bonus');
      assert.equal(level, bonusLevel);
    },
    createBonusLevel: () => bonusLevel,
  });

  assert.equal(launched, true);
  assert.deepEqual(events, ['close-modal', 'start-game']);
});

test('the Hidden Knot launcher does not close the profile or start a locked game', async () => {
  const { launchBonusGame } = await import('../src/app.js');
  const events = [];

  const launched = launchBonusGame({
    xp: 499,
    closeModal: () => events.push('close-modal'),
    startLevel: () => events.push('start-game'),
    createBonusLevel: () => ({ id: 'bonus-knot' }),
  });

  assert.equal(launched, false);
  assert.deepEqual(events, []);
});

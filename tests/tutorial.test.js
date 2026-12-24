import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TUTORIAL_STEPS,
  createTutorialLevel,
  applyTutorialInitialState,
  evaluateTutorialStep,
} from '../src/core/tutorial.js';
import { createState, pressCell, dragTo, endStroke, undo } from '../src/core/state.js';
import { checkSolved } from '../src/core/validate.js';
import { createStore } from '../src/store.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('tutorial has 3 valid solvable steps', () => {
  assert.equal(TUTORIAL_STEPS.length, 3);
  for (const step of TUTORIAL_STEPS) {
    const level = createTutorialLevel(step);
    const state = createState(level);
    for (let c = 0; c < level.colors; c++) {
      state.strands[c] = level.solution[c].slice();
    }
    state.occupancy.fill(-1);
    for (let c = 0; c < level.colors; c++) {
      for (const cell of state.strands[c]) state.occupancy[cell] = c;
    }
    assert.equal(checkSolved(state).solved, true, step.id);
  }
});

test('step 1 gates progression until both pairs are connected', () => {
  const step = TUTORIAL_STEPS[0];
  const state = createState(createTutorialLevel(step));
  assert.equal(evaluateTutorialStep(step, state).complete, false);

  pressCell(state, 0);
  dragTo(state, 1);
  dragTo(state, 2);
  endStroke(state);
  assert.equal(evaluateTutorialStep(step, state).complete, false);

  pressCell(state, 3);
  dragTo(state, 4);
  dragTo(state, 5);
  endStroke(state);
  assert.equal(evaluateTutorialStep(step, state).complete, true);
});

test('step 2 warns when dots connect with empty tiles and completes on full coverage', () => {
  const step = TUTORIAL_STEPS[1];
  const state = createState(createTutorialLevel(step));

  // Connect directly leaving 4 empty cells
  pressCell(state, 0);
  dragTo(state, 1);
  endStroke(state);
  const partial = evaluateTutorialStep(step, state);
  assert.equal(partial.complete, false);
  assert.equal(partial.feedbackKey, 'tutorial.step2.emptyWarning');

  // Redraw full 6-cell Hamiltonian path
  pressCell(state, 0);
  dragTo(state, 3);
  dragTo(state, 4);
  dragTo(state, 5);
  dragTo(state, 2);
  dragTo(state, 1);
  endStroke(state);
  assert.equal(evaluateTutorialStep(step, state).complete, true);
});

test('step 3 requires retracing or undoing before completing the board', () => {
  const step = TUTORIAL_STEPS[2];
  const state = createState(createTutorialLevel(step));
  applyTutorialInitialState(state, step);
  assert.deepEqual(state.strands[0], [0, 1, 2]);
  assert.equal(evaluateTutorialStep(step, state, {}).complete, false);

  // Undo works right away because initial state seeds a snapshot
  assert.equal(undo(state), true);
  const mid = evaluateTutorialStep(step, state, { undone: true });
  assert.equal(mid.complete, false);
  assert.equal(mid.feedbackKey, 'tutorial.step3.afterRetrace');

  // Complete full coverage path
  pressCell(state, 0);
  dragTo(state, 3);
  dragTo(state, 4);
  dragTo(state, 1);
  dragTo(state, 2);
  dragTo(state, 5);
  endStroke(state);
  assert.equal(evaluateTutorialStep(step, state, { undone: true }).complete, true);
});

test('completing or skipping tutorial persists without changing XP or campaign progress', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  assert.equal(store.getSetting('tutorialDone', false), false);

  store.setSetting('tutorialDone', true);
  assert.equal(store.playerProfile().xp, 0);
  assert.equal(store.totals(180).done, 0);

  const reopened = createStore(storage);
  assert.equal(reopened.getSetting('tutorialDone', false), true);
  assert.equal(reopened.playerProfile().xp, 0);
});

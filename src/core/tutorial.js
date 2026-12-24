import { normalizeLevel } from './level.js';
import { isColorComplete } from './state.js';
import { checkSolved } from './validate.js';

/**
 * Interactive 3-step onboarding tutorial definitions.
 * Every step uses the real puzzle engine and renderer without mutating
 * campaign progress, XP, streaks, or player records.
 */
export const TUTORIAL_STEPS = Object.freeze([
  {
    id: 'connect',
    titleKey: 'tutorial.step1.title',
    bodyKey: 'tutorial.step1.body',
    promptKey: 'tutorial.step1.prompt',
    doneKey: 'tutorial.step1.done',
    level: {
      id: 'tutorial-connect',
      chapter: 0,
      name: { fa: 'تمرین اتصال', en: 'Connect practice' },
      w: 3,
      h: 2,
      colors: 2,
      walls: [],
      dots: [
        [0, 0, 0], [2, 0, 0],
        [0, 1, 1], [2, 1, 1],
      ],
      solution: [
        [[0, 0], [1, 0], [2, 0]],
        [[0, 1], [1, 1], [2, 1]],
      ],
      prefill: {},
      difficulty: 1,
    },
    initialStrands: null,
    requiresCorrection: false,
    hintCells: [0, 1, 2],
  },
  {
    id: 'fill',
    titleKey: 'tutorial.step2.title',
    bodyKey: 'tutorial.step2.body',
    promptKey: 'tutorial.step2.prompt',
    doneKey: 'tutorial.step2.done',
    level: {
      id: 'tutorial-fill',
      chapter: 0,
      name: { fa: 'تمرین پر کردن', en: 'Fill practice' },
      w: 3,
      h: 2,
      colors: 1,
      walls: [],
      dots: [
        [0, 0, 0], [1, 0, 0],
      ],
      solution: [
        [[0, 0], [0, 1], [1, 1], [2, 1], [2, 0], [1, 0]],
      ],
      prefill: {},
      difficulty: 1,
    },
    initialStrands: null,
    requiresCorrection: false,
    hintCells: [0, 3, 4, 5, 2, 1],
  },
  {
    id: 'retrace',
    titleKey: 'tutorial.step3.title',
    bodyKey: 'tutorial.step3.body',
    promptKey: 'tutorial.step3.prompt',
    doneKey: 'tutorial.step3.done',
    level: {
      id: 'tutorial-retrace',
      chapter: 0,
      name: { fa: 'تمرین اصلاح مسیر', en: 'Retrace practice' },
      w: 3,
      h: 2,
      colors: 1,
      walls: [],
      dots: [
        [0, 0, 0], [2, 1, 0],
      ],
      solution: [
        [[0, 0], [0, 1], [1, 1], [1, 0], [2, 0], [2, 1]],
      ],
      prefill: {},
      difficulty: 1,
    },
    // Starts with an intentional wrong detour into the top-right corner.
    initialStrands: [[0, 1, 2]],
    requiresCorrection: true,
    hintCells: [0, 3, 4, 1, 2, 5],
  },
]);

export function getTutorialStep(index) {
  return TUTORIAL_STEPS[index] || null;
}

export function createTutorialLevel(step) {
  return normalizeLevel(step.level);
}

/**
 * Seeds a tutorial step's initial strand and an undo snapshot so players can
 * practise BOTH retracing backwards along the line and tapping Undo.
 */
export function applyTutorialInitialState(state, step) {
  if (!step?.initialStrands) return;
  state.history = [{
    strands: step.level.solution.map(() => []),
    moves: 0,
  }];
  state.strands = step.initialStrands.map((s) => s.slice());
  state.moves = 2;
  state.occupancy.fill(-1);
  for (let c = 0; c < state.colors; c++) {
    for (const cell of state.strands[c]) state.occupancy[cell] = c;
  }
}

/**
 * Determines whether the player actually completed the hands-on task for a step.
 */
export function evaluateTutorialStep(step, state, tracker = {}) {
  if (!step || !state) return { complete: false, feedbackKey: null };

  if (step.id === 'connect') {
    const allConnected = Array.from({ length: state.colors }, (_, c) => isColorComplete(state, c)).every(Boolean);
    return {
      complete: allConnected,
      feedbackKey: allConnected ? step.doneKey : null,
    };
  }

  if (step.id === 'fill') {
    const solved = checkSolved(state).solved;
    if (solved) return { complete: true, feedbackKey: step.doneKey };
    if (isColorComplete(state, 0)) {
      return { complete: false, feedbackKey: 'tutorial.step2.emptyWarning' };
    }
    return { complete: false, feedbackKey: null };
  }

  if (step.id === 'retrace') {
    const solved = checkSolved(state).solved;
    const corrected = Boolean(tracker.retracted || tracker.undone);
    if (corrected && solved) {
      return { complete: true, feedbackKey: step.doneKey };
    }
    if (corrected && !solved) {
      return { complete: false, feedbackKey: 'tutorial.step3.afterRetrace' };
    }
    return { complete: false, feedbackKey: null };
  }

  return { complete: checkSolved(state).solved, feedbackKey: null };
}

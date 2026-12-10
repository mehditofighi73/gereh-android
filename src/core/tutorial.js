/**
 * A tiny, deterministic practice board used by the interactive onboarding.
 * Each colour owns two complete rows in a serpentine path so the player can
 * learn drag-to-connect and full-board coverage without walls or distractions.
 */
export function createTutorialLevel() {
  return {
    id: 'tutorial-first-lines',
    chapter: 0,
    name: { fa: 'آموزشِ نخستین گره', en: 'First Lines Tutorial' },
    w: 4,
    h: 4,
    colors: 2,
    walls: [],
    dots: [[0, 0, 0], [0, 1, 0], [0, 2, 1], [0, 3, 1]],
    solution: [
      [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [2, 1], [1, 1], [0, 1]],
      [[0, 2], [1, 2], [2, 2], [3, 2], [3, 3], [2, 3], [1, 3], [0, 3]],
    ],
    prefill: {},
    difficulty: 1,
  };
}

/** Return the first incomplete lesson stage, or 3 when the exercise is solved. */
export function getTutorialStage(state) {
  if (!state) return 1;
  const firstComplete = state.strands[0]?.length === 8;
  const secondComplete = state.strands[1]?.length === 8;
  if (firstComplete && secondComplete) return 3;
  return firstComplete ? 2 : 1;
}

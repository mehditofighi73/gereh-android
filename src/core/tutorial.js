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

/** Return the first incomplete lesson stage, or 3 only when every tile is covered. */
export function getTutorialStage(state) {
  if (!state) return 1;
  const firstComplete = state.dotCells[0].every((dot) => state.strands[0].includes(dot));
  const secondComplete = state.dotCells[1].every((dot) => state.strands[1].includes(dot));
  const boardCovered = state.occupancy && state.occupancy.every((owner) => owner >= 0);
  if (firstComplete && secondComplete && boardCovered) return 3;
  return firstComplete ? 2 : 1;
}

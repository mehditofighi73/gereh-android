import { isColorComplete } from './state.js';
import { validateBoardSymmetry } from './symmetry.js';

/** Full board check: every colour connected, every playable cell filled, and mirror symmetry satisfied when enabled. */
export function checkSolved(state) {
  const incomplete = [];
  for (let c = 0; c < state.colors; c++) {
    if (!isColorComplete(state, c)) incomplete.push(c);
  }
  const empty = [];
  for (let i = 0; i < state.w * state.h; i++) {
    if (state.walls[i]) continue;
    if (state.occupancy[i] < 0) empty.push(i);
  }
  if (!state.symmetry) {
    return { solved: incomplete.length === 0 && empty.length === 0, incomplete, empty };
  }
  const sym = validateBoardSymmetry(state);
  return {
    solved: incomplete.length === 0 && empty.length === 0 && sym.valid,
    incomplete,
    empty,
    symmetryValid: sym.valid,
    symmetryViolations: sym.violations,
  };
}

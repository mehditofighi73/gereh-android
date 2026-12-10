import { isColorComplete } from './state.js';

/** Full board check: every colour connected and every playable cell filled. */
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
  return { solved: incomplete.length === 0 && empty.length === 0, incomplete, empty };
}

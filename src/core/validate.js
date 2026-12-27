import { isColorComplete, cellOwners, strandPassageAxis } from './state.js';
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
  // Every bridge must be crossed by exactly two strands passing
  // straight through on perpendicular axes.
  const bridgeViolations = [];
  for (const cell of state.bridgeCells || []) {
    const owners = cellOwners(state, cell);
    const axes = owners.map((owner) => strandPassageAxis(state, owner, cell));
    if (owners.length !== 2 || axes.includes('tip') || axes.includes('turn')
        || axes[0] === axes[1]) {
      bridgeViolations.push(cell);
    }
  }
  if (!state.symmetry) {
    return {
      solved: incomplete.length === 0 && empty.length === 0
        && bridgeViolations.length === 0,
      incomplete, empty, bridgeViolations,
    };
  }
  const sym = validateBoardSymmetry(state);
  return {
    solved: incomplete.length === 0 && empty.length === 0 && sym.valid && bridgeViolations.length === 0,
    incomplete,
    empty,
    symmetryValid: sym.valid,
    symmetryViolations: sym.violations,
  };
}

import { isColorComplete } from './state.js';
import { searchCompletions } from './solver.js';
import { validateBoardSymmetry } from './symmetry.js';

export function selectHintTarget(state, solutions, hintCount = 1) {
  let best = null;
  const count = Math.max(1, Math.floor(hintCount));

  for (let color = 0; color < state.colors; color++) {
    if (isColorComplete(state, color)) continue;
    const strand = state.strands[color];
    const solution = new Set(solutions[color]);
    if (strand.some((cell) => !solution.has(cell))) {
      return { color, cells: strand.slice(), incompatible: true };
    }
    const drawn = new Set(strand);
    const remaining = solutions[color].filter((cell) => !drawn.has(cell));
    if (!remaining.length) continue;
    if (!best || strand.length < best.drawn) {
      best = { color, cells: remaining.slice(0, count), drawn: strand.length, incompatible: false };
    }
  }
  return best;
}

function isPrefix(prefix, full) {
  if (prefix.length > full.length) return false;
  for (let i = 0; i < prefix.length; i++) if (prefix[i] !== full[i]) return false;
  return true;
}

/** The authored solution, oriented to continue the strands already drawn, or null. */
function orientStoredSolution(state, solutions) {
  const oriented = [];
  for (let color = 0; color < state.colors; color++) {
    const strand = state.strands[color];
    const solution = solutions[color];
    if (!strand.length || isPrefix(strand, solution)) {
      oriented.push(solution);
    } else {
      const reversed = solution.slice().reverse();
      if (!isPrefix(strand, reversed)) return null;
      oriented.push(reversed);
    }
  }
  return oriented;
}

function nextCells(state, completion, count) {
  let best = null;
  for (let color = 0; color < state.colors; color++) {
    if (isColorComplete(state, color)) continue;
    const drawn = state.strands[color].length;
    const remaining = completion[color].slice(drawn);
    if (!remaining.length) continue;
    if (!best || drawn < best.drawn) best = { color, cells: remaining.slice(0, count), drawn };
  }
  return best;
}

const HINT_NODE_CAP = 120_000;
const CONFLICT_NODE_CAP = 80_000;

function completionRespectsSymmetry(state, completion) {
  if (!state.symmetry) return true;
  return validateBoardSymmetry({
    w: state.w,
    h: state.h,
    colors: state.colors,
    symmetry: state.symmetry,
    strands: completion,
  }).valid;
}

/**
 * Choose what a hint should show. Unlike selectHintTarget this never treats a
 * valid alternative route as a mistake: levels can have several solutions, so
 * the hint is derived from the board as drawn.
 *
 *   { kind: 'next', color, cells }      – the next cells of some valid completion;
 *   { kind: 'conflict', color, cells }  – a drawn strand that makes the board
 *                                         unsolvable (the cells to rethink);
 *   null                                – nothing left to suggest.
 */
export function resolveHint(state, solutions, hintCount = 1) {
  const count = Math.max(1, Math.floor(hintCount));

  const stored = orientStoredSolution(state, solutions);
  if (stored) {
    const next = nextCells(state, stored, count);
    return next ? { kind: 'next', color: next.color, cells: next.cells } : null;
  }

  const found = searchCompletions(state, { limit: state.symmetry ? 8 : 1, nodeCap: HINT_NODE_CAP });
  const compatible = found.solutions.find((completion) => completionRespectsSymmetry(state, completion));
  if (compatible) {
    const next = nextCells(state, compatible, count);
    return next ? { kind: 'next', color: next.color, cells: next.cells } : null;
  }

  if (found.exhausted && !state.symmetry) {
    // No completion keeps every drawn strand. Find the shortest strand whose
    // removal makes the board solvable again and point the player at it.
    const candidates = [];
    for (let color = 0; color < state.colors; color++) {
      const base = state.prefill[color] ? state.prefill[color].length : 0;
      if (state.strands[color].length > base) candidates.push(color);
    }
    candidates.sort((a, b) => state.strands[a].length - state.strands[b].length);
    for (const color of candidates) {
      const strands = state.strands.slice();
      strands[color] = state.prefill[color] ? state.prefill[color].slice() : [];
      const retry = searchCompletions(state, { limit: 1, nodeCap: CONFLICT_NODE_CAP, strands });
      if (retry.solutions.length) {
        return { kind: 'conflict', color, cells: state.strands[color].slice() };
      }
    }
  }

  // Search budget exhausted or no single strand explains it: fall back to the authored solution.
  const fallback = selectHintTarget(state, solutions, count);
  if (!fallback) return null;
  return { kind: fallback.incompatible ? 'conflict' : 'next', color: fallback.color, cells: fallback.cells };
}

/** Stars after the hint fairness cap: any hint in an attempt caps at 2. */
export function capStarsForHints(stars, hintsUsed) {
  return hintsUsed > 0 ? Math.min(stars, 2) : stars;
}

import { isColorComplete } from './state.js';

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

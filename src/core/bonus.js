import { validateLevel, normalizeLevel } from './level.js';
import { createState, rebuildOccupancy } from './state.js';
import { checkSolved } from './validate.js';

function buildSerpentinePath(size) {
  const path = [];
  for (let y = 0; y < size; y++) {
    if (y % 2 === 0) {
      for (let x = 0; x < size; x++) path.push([x, y]);
    } else {
      for (let x = size - 1; x >= 0; x--) path.push([x, y]);
    }
  }
  return path;
}

export function createBonusLevel() {
  const path = buildSerpentinePath(7);
  const lengths = [10, 10, 9, 10, 10];
  const segments = [];
  let offset = 0;
  for (const length of lengths) {
    segments.push(path.slice(offset, offset + length));
    offset += length;
  }

  const dots = [];
  const solution = [];
  const prefill = {};
  segments.forEach((segment, color) => {
    dots.push(
      [...segment[0], color],
      [...segment[segment.length - 1], color],
    );
    if (color === 1 || color === 3) {
      dots.push([...segment[color === 1 ? 4 : 5], color]);
    }
    solution.push(segment);
    if (color === 4) prefill[color] = segment.slice(0, 2);
  });

  return {
    id: 'bonus-knot',
    chapter: 0,
    name: { fa: 'گره راز', en: 'The Hidden Knot' },
    w: 7,
    h: 7,
    colors: 5,
    walls: [],
    dots,
    solution,
    prefill,
    difficulty: 5,
    bonus: true,
  };
}

export function validateBonusLevel() {
  const level = normalizeLevel(createBonusLevel());
  const problems = validateLevel(level);
  if (problems.length) return problems;

  const solvedState = createState(level);
  solvedState.strands = level.solution.map((strand) => strand.slice());
  rebuildOccupancy(solvedState);
  return checkSolved(solvedState).solved ? [] : ['solution does not satisfy the game win condition'];
}

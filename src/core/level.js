import { cellIndex, areAdjacent } from './grid.js';
import { normalizeSymmetry } from './symmetry.js';

export const COLOR_COUNT = 12;

/** Normalise a raw level definition into the runtime shape. */
export function normalizeLevel(def) {
  const w = def.w;
  const h = def.h;
  const walls = new Uint8Array(w * h);
  for (const [x, y] of def.walls || []) walls[cellIndex(w, x, y)] = 1;

  const dots = new Int16Array(w * h).fill(-1);
  const dotCells = Array.from({ length: def.colors }, () => []);
  for (const [x, y, c] of def.dots || []) {
    const idx = cellIndex(w, x, y);
    dots[idx] = c;
    dotCells[c].push(idx);
  }

  const prefill = Array.from({ length: def.colors }, () => []);
  for (const [c, cells] of Object.entries(def.prefill || {})) {
    prefill[Number(c)] = cells.map(([x, y]) => cellIndex(w, x, y));
  }

  const solution = (def.solution || []).map((seg) => seg.map(([x, y]) => cellIndex(w, x, y)));

  return {
    id: def.id,
    chapter: def.chapter,
    name: def.name,
    w,
    h,
    colors: def.colors,
    walls,
    dots,
    dotCells,
    prefill,
    solution,
    difficulty: def.difficulty || 1,
    tutorial: def.tutorial || null,
    symmetry: normalizeSymmetry(def.symmetry, w, h),
  };
}

/** Structural check used by the test-suite and the level pack builder. */
export function validateLevel(level) {
  const { w, h, walls, dots, dotCells, prefill, solution } = level;
  const problems = [];
  const seen = new Set();

  for (let c = 0; c < solution.length; c++) {
    const seg = solution[c];
    if (seg.length < 2) problems.push(`colour ${c}: solution too short`);
    for (let i = 0; i < seg.length; i++) {
      const cell = seg[i];
      if (seen.has(cell)) problems.push(`colour ${c}: cell ${cell} used twice`);
      seen.add(cell);
      if (walls[cell]) problems.push(`colour ${c}: cell ${cell} is a wall`);
      if (i > 0 && !areAdjacent(w, seg[i - 1], cell)) {
        problems.push(`colour ${c}: cells ${seg[i - 1]} and ${cell} are not adjacent`);
      }
    }
    // every dot of the colour must sit on the strand, in order
    const dotSet = new Set(dotCells[c]);
    for (const d of dotSet) if (!seg.includes(d)) problems.push(`colour ${c}: dot ${d} not on strand`);
    if (dotSet.size < 2) problems.push(`colour ${c}: needs at least two dots`);
    // dots of a colour must be unique cells
    if (dotSet.size !== dotCells[c].length) problems.push(`colour ${c}: duplicate dots`);
    // prefilled cells must belong to the strand
    for (const p of prefill[c]) if (!seg.includes(p)) problems.push(`colour ${c}: prefill cell ${p} off strand`);
  }

  // every playable cell must be covered exactly once
  for (let i = 0; i < w * h; i++) {
    if (walls[i]) {
      if (seen.has(i)) problems.push(`wall cell ${i} is covered`);
      continue;
    }
    if (!seen.has(i)) problems.push(`cell ${i} is never covered`);
  }

  // dots must not sit on walls
  for (let i = 0; i < w * h; i++) if (dots[i] >= 0 && walls[i]) problems.push(`dot on wall at ${i}`);

  return problems;
}

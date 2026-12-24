import { cellIndex, areAdjacent } from './grid.js';
import { normalizeSymmetry } from './symmetry.js';

export const COLOR_COUNT = 12;
export const MAX_BOARD_DIM = 24;

function isValidCoordPair(pair, w, h) {
  return Array.isArray(pair) && pair.length >= 2
    && Number.isInteger(pair[0]) && Number.isInteger(pair[1])
    && pair[0] >= 0 && pair[0] < w && pair[1] >= 0 && pair[1] < h;
}

/** Validate a raw level object before normalizing it into TypedArrays. */
export function validateRawLevel(def) {
  const problems = [];
  if (!def || typeof def !== 'object' || Array.isArray(def)) {
    return ['level definition must be an object'];
  }
  const { w, h, colors } = def;
  if (!Number.isInteger(w) || w < 1 || w > MAX_BOARD_DIM) {
    problems.push(`invalid width: ${String(w)}`);
  }
  if (!Number.isInteger(h) || h < 1 || h > MAX_BOARD_DIM) {
    problems.push(`invalid height: ${String(h)}`);
  }
  if (!Number.isInteger(colors) || colors < 1 || colors > COLOR_COUNT) {
    problems.push(`invalid colour count: ${String(colors)}`);
  }
  if (problems.length) return problems;

  if (def.walls !== undefined && !Array.isArray(def.walls)) {
    problems.push('walls must be an array');
  } else {
    const seenWalls = new Set();
    for (const pair of def.walls || []) {
      if (!isValidCoordPair(pair, w, h)) {
        problems.push(`wall out of bounds: ${JSON.stringify(pair)}`);
        continue;
      }
      const key = `${pair[0]},${pair[1]}`;
      if (seenWalls.has(key)) problems.push(`duplicate wall at ${key}`);
      seenWalls.add(key);
    }
  }

  if (def.dots !== undefined && !Array.isArray(def.dots)) {
    problems.push('dots must be an array');
  } else {
    const seenDots = new Set();
    for (const entry of def.dots || []) {
      if (!Array.isArray(entry) || entry.length < 3 || !isValidCoordPair(entry, w, h)) {
        problems.push(`invalid dot entry: ${JSON.stringify(entry)}`);
        continue;
      }
      const color = entry[2];
      if (!Number.isInteger(color) || color < 0 || color >= colors) {
        problems.push(`invalid dot colour: ${String(color)}`);
        continue;
      }
      const key = `${entry[0]},${entry[1]}`;
      if (seenDots.has(key)) problems.push(`duplicate dot at ${key}`);
      seenDots.add(key);
    }
  }

  if (def.prefill !== undefined) {
    if (!def.prefill || typeof def.prefill !== 'object' || Array.isArray(def.prefill)) {
      problems.push('prefill must be an object');
    } else {
      for (const [rawColor, cells] of Object.entries(def.prefill)) {
        const c = Number(rawColor);
        if (!Number.isInteger(c) || c < 0 || c >= colors) {
          problems.push(`invalid prefill colour: ${rawColor}`);
          continue;
        }
        if (!Array.isArray(cells)) {
          problems.push(`prefill for colour ${c} must be an array`);
          continue;
        }
        for (const pair of cells) {
          if (!isValidCoordPair(pair, w, h)) {
            problems.push(`prefill cell out of bounds for colour ${c}: ${JSON.stringify(pair)}`);
          }
        }
      }
    }
  }

  if (def.solution !== undefined) {
    if (!Array.isArray(def.solution)) {
      problems.push('solution must be an array');
    } else {
      for (let c = 0; c < def.solution.length; c++) {
        const seg = def.solution[c];
        if (!Array.isArray(seg)) {
          problems.push(`solution segment ${c} must be an array`);
          continue;
        }
        for (const pair of seg) {
          if (!isValidCoordPair(pair, w, h)) {
            problems.push(`solution cell out of bounds for colour ${c}: ${JSON.stringify(pair)}`);
          }
        }
      }
    }
  }

  return problems;
}

/** Normalise a raw level definition into the runtime shape. */
export function normalizeLevel(def) {
  const rawProblems = validateRawLevel(def);
  if (rawProblems.length) {
    throw new Error(`Invalid level definition${def?.id ? ` (${def.id})` : ''}: ${rawProblems[0]}`);
  }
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
  if (!level || typeof level !== 'object') return ['level must be an object'];
  const { w, h, walls, dots, dotCells, prefill, solution } = level;
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > MAX_BOARD_DIM || h > MAX_BOARD_DIM) {
    return [`invalid board dimensions: ${String(w)}x${String(h)}`];
  }
  const size = w * h;
  const problems = [];
  const seen = new Set();

  for (let c = 0; c < solution.length; c++) {
    const seg = solution[c];
    if (!Array.isArray(seg) || seg.length < 2) {
      problems.push(`colour ${c}: solution too short`);
      continue;
    }
    for (let i = 0; i < seg.length; i++) {
      const cell = seg[i];
      if (!Number.isInteger(cell) || cell < 0 || cell >= size) {
        problems.push(`colour ${c}: cell ${String(cell)} out of bounds`);
        continue;
      }
      if (seen.has(cell)) problems.push(`colour ${c}: cell ${cell} used twice`);
      seen.add(cell);
      if (walls[cell]) problems.push(`colour ${c}: cell ${cell} is a wall`);
      if (i > 0 && Number.isInteger(seg[i - 1]) && seg[i - 1] >= 0 && seg[i - 1] < size && !areAdjacent(w, seg[i - 1], cell)) {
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
  for (let i = 0; i < size; i++) {
    if (walls[i]) {
      if (seen.has(i)) problems.push(`wall cell ${i} is covered`);
      continue;
    }
    if (!seen.has(i)) problems.push(`cell ${i} is never covered`);
  }

  // dots must not sit on walls
  for (let i = 0; i < size; i++) if (dots[i] >= 0 && walls[i]) problems.push(`dot on wall at ${i}`);

  return problems;
}

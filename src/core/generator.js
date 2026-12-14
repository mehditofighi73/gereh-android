import { createRng } from './rng.js';
import { DIRS, cellIndex, inBounds } from './grid.js';

/**
 * Procedural level generator.
 *
 * A level is built by finding a Hamiltonian path over every non-wall cell
 * (backbite algorithm) and cutting that path into K segments. Each segment is
 * one colour's strand: its two ends become the dots, and the segment itself is
 * the stored solution.
 */
export const WALL_PATTERNS = ['none', 'cross', 'corners', 'diamond', 'scatter', 'maze'];

export function makeWalls(w, h, pattern, rng, requestedCount = null) {
  const walls = [];
  const wallKeys = new Set();
  const add = (x, y) => {
    if (!inBounds(w, h, x, y)) return;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) return; // keep the frame playable
    const key = cellIndex(w, x, y);
    if (wallKeys.has(key)) return;
    wallKeys.add(key);
    walls.push([x, y]);
  };
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);

  switch (pattern) {
    case 'none':
      break;
    case 'cross':
      add(cx, cy);
      add(cx - 1, cy);
      add(cx + 1, cy);
      add(cx, cy - 1);
      add(cx, cy + 1);
      break;
    case 'corners':
      add(1, 1);
      add(w - 2, 1);
      add(1, h - 2);
      add(w - 2, h - 2);
      break;
    case 'diamond':
      for (let r = 0; r < 2; r++) {
        add(cx - r, cy);
        add(cx + r, cy);
        add(cx, cy - r);
        add(cx, cy + r);
      }
      break;
    case 'scatter': {
      const n = 2 + rng.int(3);
      for (let i = 0; i < n; i++) {
        const x = 1 + rng.int(Math.max(1, w - 2));
        const y = 1 + rng.int(Math.max(1, h - 2));
        add(x, y);
        add(w - 1 - x, h - 1 - y); // keep the layout symmetric
      }
      break;
    }
    case 'maze': {
      const target = requestedCount ?? Math.max(8, Math.round(w * h * 0.14));
      let attempts = 0;
      while (walls.length < target && attempts++ < target * 30) {
        const x = 1 + rng.int(Math.max(1, w - 2));
        const y = 1 + rng.int(Math.max(1, h - 2));
        add(x, y);
        if (walls.length < target && rng.chance(0.8)) add(w - 1 - x, h - 1 - y);
      }
      break;
    }
    default:
      break;
  }
  return walls;
}

function freeCells(w, h, wallSet) {
  const cells = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = cellIndex(w, x, y);
      if (!wallSet.has(c)) cells.push(c);
    }
  }
  return cells;
}

function adjacencyList(w, h, free) {
  const set = new Set(free);
  const map = new Map();
  for (const c of free) {
    const x = c % w;
    const y = Math.floor(c / w);
    const list = [];
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(w, h, nx, ny)) continue;
      const n = cellIndex(w, nx, ny);
      if (set.has(n)) list.push(n);
    }
    map.set(c, list);
  }
  return map;
}

/** Black/white imbalance of the free cells — a path can only cover an even mix. */
function parityDiff(w, h, wallSet) {
  let diff = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (wallSet.has(cellIndex(w, x, y))) continue;
      diff += (x + y) % 2 === 0 ? 1 : -1;
    }
  }
  return diff;
}

function isConnected(w, h, free, wallSet) {
  if (free.length === 0) return false;
  const seen = new Set([free[0]]);
  const queue = [free[0]];
  while (queue.length) {
    const c = queue.shift();
    const x = c % w;
    const y = Math.floor(c / w);
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(w, h, nx, ny)) continue;
      const n = cellIndex(w, nx, ny);
      if (wallSet.has(n) || seen.has(n)) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  return seen.size === free.length;
}

/**
 * Adjust the wall set until the free cells are balanced between the two
 * chessboard colours — otherwise no Hamiltonian path can exist.
 */
function balanceParity(w, h, wallSet, free) {
  const walls = [...wallSet];
  for (let step = 0; step < 10; step++) {
    const diff = parityDiff(w, h, wallSet);
    if (Math.abs(diff) <= 1) return true;
    const currentFree = freeCells(w, h, wallSet);

    let applied = false;
    for (const c of walls) {
      if (!wallSet.has(c)) continue;
      const trial = new Set(wallSet);
      trial.delete(c);
      if (Math.abs(parityDiff(w, h, trial)) >= Math.abs(diff)) continue;
      const trialFree = freeCells(w, h, trial);
      if (!isConnected(w, h, trialFree, trial)) continue;
      wallSet.clear();
      for (const t of trial) wallSet.add(t);
      applied = true;
      break;
    }
    if (applied) continue;

    for (const c of currentFree) {
      if (wallSet.has(c)) continue;
      const trial = new Set(wallSet);
      trial.add(c);
      if (Math.abs(parityDiff(w, h, trial)) >= Math.abs(diff)) continue;
      const trialFree = freeCells(w, h, trial);
      if (!isConnected(w, h, trialFree, trial)) continue;
      wallSet.clear();
      for (const t of trial) wallSet.add(t);
      applied = true;
      break;
    }
    if (!applied) return false;
  }
  return Math.abs(parityDiff(w, h, wallSet)) <= 1;
}

/** Backbite Hamiltonian path search over the free cells. Returns null on failure or deadline. */
export function hamiltonianPath(w, h, free, rng, stats = null, deadline = Infinity) {
  const N = free.length;
  if (N === 0) return [];
  if (N === 1) return [free[0]];
  const adj = adjacencyList(w, h, free);
  const inPath = new Uint8Array(w * h);
  const path = [];

  for (let attempt = 0; attempt < 10; attempt++) {
    if (Date.now() >= deadline) return null;
    if (stats) stats.attempts++;
    path.length = 0;
    inPath.fill(0);
    const start = free[rng.int(free.length)];
    path.push(start);
    inPath[start] = 1;

    let guard = 0;
    while (path.length < N && guard++ < 20000) {
      // Check periodically inside the expensive search, not only between retries.
      // This keeps the advertised generation budget meaningful on slower phones.
      if ((guard & 31) === 0 && Date.now() >= deadline) return null;
      if (stats) stats.iters++;
      const tip = path[path.length - 1];
      const head = path[0];

      const tipAdj = adj.get(tip) || [];
      const headAdj = adj.get(head) || [];
      const tipCand = tipAdj.filter((c) => !inPath[c]);
      const headCand = headAdj.filter((c) => !inPath[c]);

      if (tipCand.length || headCand.length) {
        const useTip = tipCand.length && (!headCand.length || rng.chance(0.7));
        if (useTip) {
          const c = rng.pick(tipCand);
          inPath[c] = 1;
          path.push(c);
        } else {
          const c = rng.pick(headCand);
          inPath[c] = 1;
          path.unshift(c);
        }
        continue;
      }

      // Both ends are boxed in: bite the path and let it turn around.
      if (Date.now() >= deadline) return null;
      const tipChords = [];
      for (let i = 0; i <= path.length - 3; i++) {
        if (tipAdj.includes(path[i])) tipChords.push(i);
      }
      if (tipChords.length) {
        const k = rng.pick(tipChords);
        const headPart = path.slice(0, k + 1);
        const tailPart = path.slice(k + 1).reverse();
        path.length = 0;
        for (const c of headPart) path.push(c);
        for (const c of tailPart) path.push(c);
        continue;
      }

      if (Date.now() >= deadline) return null;
      const headChords = [];
      for (let i = 2; i < path.length; i++) {
        if (headAdj.includes(path[i])) headChords.push(i);
      }
      if (headChords.length) {
        const k = rng.pick(headChords);
        const headPart = path.slice(0, k).reverse();
        const tailPart = path.slice(k);
        path.length = 0;
        for (const c of headPart) path.push(c);
        for (const c of tailPart) path.push(c);
        continue;
      }

      break; // stuck — restart from a different cell
    }
    if (path.length === N) return path.slice();
  }
  return null;
}

function cutIntoSegments(path, K, rng, minLens) {
  const N = path.length;
  const total = minLens.reduce((a, b) => a + b, 0);
  if (total > N) return null;

  // Spread the leftover cells over the segments, roughly evenly but a little
  // shuffled so the board does not always look the same.
  const extras = new Array(K).fill(0);
  const order = [];
  for (let i = 0; i < K; i++) order.push(i);
  rng.shuffle(order);
  let oi = 0;
  for (let i = 0; i < N - total; i++) {
    extras[order[oi % K]]++;
    if (rng.chance(0.35)) oi++;
  }

  const segments = [];
  let pos = 0;
  for (let i = 0; i < K; i++) {
    const len = minLens[i] + extras[i];
    segments.push(path.slice(pos, pos + len));
    pos += len;
  }
  return segments;
}

/**
 * @param {object} opts
 * @param {number} opts.w
 * @param {number} opts.h
 * @param {number} opts.colors        number of strands
 * @param {string} opts.wallPattern   one of WALL_PATTERNS
 * @param {number[]} opts.prefill     colour indices that start pre-painted
 * @param {number[]} opts.multiDot    colour indices that get a third dot
 */
export function generateLevel(opts) {
  const { w, h, colors, wallPattern = 'none', seed = 1, budgetMs = 500, wallCount = null } = opts;
  const rng = createRng(seed);
  const prefill = new Set(opts.prefill || []);
  const multiDot = new Set(opts.multiDot || []);
  const deadline = Date.now() + budgetMs;

  for (let wallTry = 0; wallTry < 12; wallTry++) {
    if (Date.now() > deadline) return null;
    const wallCells = makeWalls(w, h, wallPattern, rng, wallCount);
    const wallSet = new Set(wallCells.map(([x, y]) => cellIndex(w, x, y)));
    let free = freeCells(w, h, wallSet);

    // A free cell with no free neighbour would make the board unsolvable.
    let isolated = false;
    for (const c of free) {
      const x = c % w;
      const y = Math.floor(c / w);
      let deg = 0;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(w, h, nx, ny)) continue;
        if (!wallSet.has(cellIndex(w, nx, ny))) deg++;
      }
      if (deg === 0) {
        isolated = true;
        break;
      }
    }
    if (isolated) continue;
    if (!balanceParity(w, h, wallSet, free)) continue;
    free = freeCells(w, h, wallSet); // the balancer may have moved a wall
    if (!isConnected(w, h, free, wallSet)) continue;

    const finalWalls = [...wallSet].map((c) => [c % w, Math.floor(c / w)]);

    for (let pathTry = 0; pathTry < 8; pathTry++) {
      if (Date.now() > deadline) return null;
      const path = hamiltonianPath(w, h, free, rng, null, deadline);
      if (!path) continue;

      const minLens = [];
      for (let ci = 0; ci < colors; ci++) {
        const checkpoints = Array.isArray(opts.checkpointsPerColor)
          ? (Number(opts.checkpointsPerColor[ci]) || 0)
          : Number.isInteger(opts.checkpointsPerColor)
            ? opts.checkpointsPerColor
            : (multiDot.has(ci) ? 1 : 0);
        minLens.push(Math.max(2 + checkpoints, prefill.has(ci) ? 3 : 2));
      }
      const segments = cutIntoSegments(path, colors, rng, minLens);
      if (!segments) continue;

      const dots = [];
      const solution = [];
      const prefillCells = {};
      let usable = true;

      for (let ci = 0; ci < segments.length; ci++) {
        const seg = segments[ci];
        const checkpoints = Array.isArray(opts.checkpointsPerColor)
          ? (Number(opts.checkpointsPerColor[ci]) || 0)
          : Number.isInteger(opts.checkpointsPerColor)
            ? opts.checkpointsPerColor
            : (multiDot.has(ci) ? 1 : 0);
        if (seg.length < checkpoints + 2) {
          usable = false;
          break;
        }
        const segDots = [seg[0]];
        const checkpointIndexes = [];
        for (let j = 1; j <= checkpoints; j++) {
          let index = Math.floor((j * (seg.length - 1)) / (checkpoints + 1));
          while (checkpointIndexes.includes(index) && index < seg.length - 2) index++;
          if (checkpointIndexes.includes(index)) {
            usable = false;
            break;
          }
          checkpointIndexes.push(index);
        }
        if (!usable) break;
        for (const index of checkpointIndexes) segDots.push(seg[index]);
        segDots.push(seg[seg.length - 1]);
        for (const c of segDots) dots.push([c % w, Math.floor(c / w), ci]);
        solution.push(seg.map((c) => [c % w, Math.floor(c / w)]));

        if (prefill.has(ci)) {
          if (seg.length < 3) {
            usable = false;
            break;
          }
          prefillCells[ci] = [seg[0], seg[1]].map((c) => [c % w, Math.floor(c / w)]);
        }
      }
      if (!usable) continue;

      return {
        w,
        h,
        walls: finalWalls,
        dots,
        solution,
        prefill: prefillCells,
        wallPattern,
      };
    }
  }
  return null;
}

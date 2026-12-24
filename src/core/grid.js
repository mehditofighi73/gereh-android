// Small grid helpers shared by generator, gameplay and renderer.
export const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function cellIndex(w, x, y) {
  return y * w + x;
}

/** Bounds-checked linear index; returns -1 for invalid dimensions or coordinates. */
export function safeCellIndex(w, h, x, y) {
  if (
    !Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0
    || !Number.isInteger(x) || !Number.isInteger(y)
    || x < 0 || y < 0 || x >= w || y >= h
  ) {
    return -1;
  }
  return y * w + x;
}

export function cellXY(w, index) {
  return [index % w, Math.floor(index / w)];
}

export function inBounds(w, h, x, y) {
  return x >= 0 && y >= 0 && x < w && y < h;
}

export function areAdjacent(w, a, b) {
  const ax = a % w;
  const ay = Math.floor(a / w);
  const bx = b % w;
  const by = Math.floor(b / w);
  return Math.abs(ax - bx) + Math.abs(ay - by) === 1;
}

export function neighborsOf(w, h, index, blocked) {
  const x = index % w;
  const y = Math.floor(index / w);
  const out = [];
  for (const [dx, dy] of DIRS) {
    const nx = x + dx;
    const ny = y + dy;
    if (!inBounds(w, h, nx, ny)) continue;
    const n = cellIndex(w, nx, ny);
    if (blocked && blocked[n]) continue;
    out.push(n);
  }
  return out;
}

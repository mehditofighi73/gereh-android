/**
 * Expand a pointer jump into orthogonally adjacent board cells.
 * Cells are row-major; ties at exact diagonal crossings prefer the x-axis.
 */
export function interpolateCellPath(from, to, width) {
  if (!Number.isInteger(width) || width < 1) throw new RangeError('width must be a positive integer');
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0) return [];
  if (from === to) return [];

  let x = from % width;
  let y = Math.floor(from / width);
  const targetX = to % width;
  const targetY = Math.floor(to / width);
  const dx = targetX - x;
  const dy = targetY - y;
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  let tx = ax ? 0.5 / ax : Infinity;
  let ty = ay ? 0.5 / ay : Infinity;
  const dtx = ax ? 1 / ax : Infinity;
  const dty = ay ? 1 / ay : Infinity;
  const path = [];

  while (x !== targetX || y !== targetY) {
    if (tx <= ty) {
      x += sx;
      tx += dtx;
    } else {
      y += sy;
      ty += dty;
    }
    path.push(y * width + x);
  }
  return path;
}

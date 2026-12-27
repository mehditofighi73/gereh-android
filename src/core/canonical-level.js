/**
 * Canonical puzzle signature under all 8 dihedral board symmetries
 * (rotations and reflections) and colour permutation.
 *
 * Walls and bridge cells are transformed and sorted; dots are grouped
 * per colour with the colour labels erased; prefill strands are grouped
 * the same way (their cells transformed too). Two levels share a
 * signature only if they are the same puzzle up to rotation, reflection
 * and relabelling the colours — so a rotated or mirror-flipped copy of
 * an existing level is still recognised as a duplicate.
 */
export function canonicalLevelSignature(def) {
  const { w, h } = def;
  const transforms = [
    (x, y) => [x, y],
    (x, y) => [h - 1 - y, x],
    (x, y) => [w - 1 - x, h - 1 - y],
    (x, y) => [y, w - 1 - x],
    (x, y) => [w - 1 - x, y],
    (x, y) => [x, h - 1 - y],
    (x, y) => [y, x],
    (x, y) => [h - 1 - y, w - 1 - x],
  ];
  let best = null;
  transforms.forEach((transform, ti) => {
    const w2 = ti % 2 ? h : w;
    const h2 = ti % 2 ? w : h;
    const point = ([x, y]) => transform(x, y).join(',');
    const walls = (def.walls || []).map(point).sort().join(';');
    const bridges = (def.bridges || []).map(point).sort().join(';');
    const dotsByColor = new Map();
    for (const [x, y, color] of def.dots) {
      if (!dotsByColor.has(color)) dotsByColor.set(color, []);
      dotsByColor.get(color).push(point([x, y]));
    }
    const dots = [...dotsByColor.values()]
      .map((group) => group.sort().join(';'))
      .sort()
      .join('|');
    const prefill = Object.values(def.prefill || {})
      .map((cells) => cells.map(point).sort().join(';'))
      .sort()
      .join('|');
    const signature = `${w2}x${h2}#${walls}#${bridges}#${dots}#${prefill}`;
    if (best === null || signature < best) best = signature;
  });
  return best;
}

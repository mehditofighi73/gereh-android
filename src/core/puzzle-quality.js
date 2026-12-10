const clamp01 = (value) => Math.max(0, Math.min(1, value));

/**
 * Heuristic quality score for a generated path-cover puzzle.
 * This is a ranking signal, not a proof of solvability: callers must validate
 * the level separately before accepting it.
 */
export function scorePuzzleQuality(level) {
  const { w, h } = level;
  const walls = new Set((level.walls || []).map(([x, y]) => y * w + x));
  const strands = level.solution || [];
  const lengths = strands.map((strand) => strand.length);
  const mean = lengths.length ? lengths.reduce((sum, n) => sum + n, 0) / lengths.length : 0;
  const variance = lengths.length
    ? lengths.reduce((sum, n) => sum + (n - mean) ** 2, 0) / lengths.length
    : 0;
  const balance = mean ? clamp01(1 - Math.sqrt(variance) / mean) : 0;

  let turns = 0, edges = 0, endpointDistance = 0;
  for (const strand of strands) {
    for (let i = 1; i < strand.length; i++) {
      const dx = strand[i][0] - strand[i - 1][0];
      const dy = strand[i][1] - strand[i - 1][1];
      if (i > 1) {
        const px = strand[i - 1][0] - strand[i - 2][0];
        const py = strand[i - 1][1] - strand[i - 2][1];
        if (dx !== px || dy !== py) turns++;
      }
      edges++;
    }
    if (strand.length > 1) {
      const first = strand[0], last = strand[strand.length - 1];
      endpointDistance += Math.abs(first[0] - last[0]) + Math.abs(first[1] - last[1]);
    }
  }
  const turnRate = edges ? clamp01(turns / edges / 0.65) : 0;
  const maxDistance = Math.max(1, w + h - 2);
  const averageEndpoint = strands.length ? endpointDistance / strands.length : 0;
  const endpointRatio = averageEndpoint / maxDistance;
  const endpointSpread = clamp01(1 - Math.abs(endpointRatio - 0.52) / 0.52);

  let symmetric = 0, symmetryPairs = 0, adjacentWallEdges = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const index = y * w + x;
      const rotated = (h - 1 - y) * w + (w - 1 - x);
      if (index < rotated) {
        symmetryPairs++;
        if (walls.has(index) === walls.has(rotated)) symmetric++;
      }
      if (walls.has(index)) {
        if (x + 1 < w - 1 && walls.has(index + 1)) adjacentWallEdges++;
        if (y + 1 < h - 1 && walls.has(index + w)) adjacentWallEdges++;
      }
    }
  }
  const symmetry = symmetryPairs ? symmetric / symmetryPairs : 1;
  const wallSpread = walls.size ? clamp01(1 - adjacentWallEdges / walls.size) : 1;

  const score = balance * 0.30 + endpointSpread * 0.28 + turnRate * 0.24 +
    symmetry * 0.10 + wallSpread * 0.08;
  return Math.round(score * 100);
}

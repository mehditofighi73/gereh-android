import { cellIndex, cellXY, inBounds, areAdjacent } from './grid.js';

export const SYMMETRY_AXES = Object.freeze(['vertical', 'horizontal']);
export const SYMMETRY_VARIANTS = Object.freeze(['full', 'complete-half', 'combined']);

/**
 * Normalize raw level symmetry metadata using exact doubled integer axis math
 * to avoid floating-point drift on even (half-integer) axes.
 */
export function normalizeSymmetry(raw, w, h) {
  if (!raw || typeof raw !== 'object') return null;
  if (!SYMMETRY_AXES.includes(raw.axis)) return null;
  if (!SYMMETRY_VARIANTS.includes(raw.variant)) return null;
  const maxPos = raw.axis === 'vertical' ? w - 1 : h - 1;
  const position = raw.position === undefined ? maxPos / 2 : Number(raw.position);
  if (!Number.isFinite(position)) return null;
  const doublePos = Math.round(position * 2);
  if (Math.abs(position * 2 - doublePos) > 1e-9) return null;
  if (doublePos < 0 || doublePos > maxPos * 2) return null;

  const pairs = Array.isArray(raw.pairs)
    ? raw.pairs.map((p) => [Number(p[0]), Number(p[1])])
    : [];

  return {
    axis: raw.axis,
    position: doublePos / 2,
    doublePos,
    variant: raw.variant,
    pairs,
  };
}

/**
 * Reflect grid coordinates (x, y) across the mirror axis strictly in grid space:
 * - Vertical:   reflectedColumn = axisColumn * 2 - originalColumn
 * - Horizontal: reflectedRow    = axisRow    * 2 - originalRow
 */
export function reflectXY(w, h, x, y, symmetry) {
  if (!symmetry) return { x, y, valid: inBounds(w, h, x, y), index: inBounds(w, h, x, y) ? cellIndex(w, x, y) : -1 };
  const rx = symmetry.axis === 'vertical' ? symmetry.doublePos - x : x;
  const ry = symmetry.axis === 'horizontal' ? symmetry.doublePos - y : y;
  const valid = Number.isInteger(rx) && Number.isInteger(ry) && inBounds(w, h, rx, ry);
  return {
    x: rx,
    y: ry,
    valid,
    index: valid ? cellIndex(w, rx, ry) : -1,
  };
}

/** Reflect a linear cell index across the symmetry axis; returns -1 if out of bounds. */
export function reflectCell(w, h, index, symmetry) {
  if (!symmetry || !Number.isInteger(index) || index < 0 || index >= w * h) return -1;
  const [x, y] = cellXY(w, index);
  const r = reflectXY(w, h, x, y, symmetry);
  return r.valid ? r.index : -1;
}

/** True if the cell sits directly on the mirror axis (maps onto itself). */
export function isOnMirrorAxis(w, h, index, symmetry) {
  if (!symmetry || index < 0 || index >= w * h) return false;
  return reflectCell(w, h, index, symmetry) === index;
}

/** Return the mirror partner colour index for `color`, or -1 if unpaired. */
export function partnerColorOf(symmetry, color) {
  if (!symmetry?.pairs) return -1;
  for (const [a, b] of symmetry.pairs) {
    if (a === color) return b;
    if (b === color) return a;
  }
  return -1;
}

/**
 * Reflect an entire path. Fails loudly with { ok: false, reason, at } if any
 * cell leaves the grid — never silently discards invalid reflected segments.
 */
export function reflectPath(w, h, path, symmetry) {
  const out = [];
  for (let i = 0; i < path.length; i++) {
    const r = reflectCell(w, h, path[i], symmetry);
    if (r < 0) return { ok: false, reason: 'mirror-bounds', at: path[i], path: [] };
    out.push(r);
  }
  return { ok: true, reason: null, at: -1, path: out };
}

function sameSequence(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Check whether two strands are exact mirror reflections of each other
 * (allowing either traversal direction so starting from either dot works).
 */
export function areStrandsMirrored(w, h, strandA, strandB, symmetry) {
  const reflected = reflectPath(w, h, strandA, symmetry);
  if (!reflected.ok) return { ok: false, violations: strandA.slice() };
  if (sameSequence(reflected.path, strandB)) return { ok: true, violations: [] };
  const reversed = reflected.path.slice().reverse();
  if (sameSequence(reversed, strandB)) return { ok: true, violations: [] };

  const violations = [];
  const bSet = new Set(strandB);
  const rSet = new Set(reflected.path);
  for (const cell of reflected.path) {
    if (!bSet.has(cell) && cell >= 0) violations.push(cell);
  }
  for (const cell of strandB) {
    if (!rSet.has(cell) && cell >= 0) violations.push(cell);
  }
  if (violations.length === 0) {
    // Both strands occupy the same cells but in a different order (broken mirror shape):
    // report mismatched positions against whichever orientation has fewer differences.
    const diffAgainst = (target) => {
      const out = [];
      const len = Math.max(target.length, strandB.length);
      for (let i = 0; i < len; i++) {
        if (target[i] !== strandB[i]) {
          if (target[i] >= 0) out.push(target[i]);
          if (strandB[i] >= 0) out.push(strandB[i]);
        }
      }
      return out;
    };
    const fwdDiff = diffAgainst(reflected.path);
    const revDiff = diffAgainst(reversed);
    return { ok: false, violations: [...new Set(fwdDiff.length <= revDiff.length ? fwdDiff : revDiff)] };
  }
  return { ok: false, violations: [...new Set(violations)] };
}

/**
 * Full runtime symmetry validator invoked by checkSolved(state).
 * Returns { valid, violations, pairs }.
 */
export function validateBoardSymmetry(state) {
  const sym = state?.symmetry;
  if (!sym) return { valid: true, violations: [], pairs: [] };

  const violations = new Set();
  const pairResults = [];

  for (const [a, b] of sym.pairs) {
    const strandA = state.strands[a] || [];
    const strandB = state.strands[b] || [];
    const check = areStrandsMirrored(state.w, state.h, strandA, strandB, sym);
    pairResults.push({ a, b, ok: check.ok, violations: check.violations });
    if (!check.ok) {
      for (const cell of check.violations) violations.add(cell);
    }
  }

  return {
    valid: pairResults.every((r) => r.ok),
    violations: [...violations],
    pairs: pairResults,
  };
}

/**
 * Structural validator specifically for mirror symmetry level definitions.
 * Checks walls, dots, adjacency, duplicate occupancy, reflection bounds,
 * self-intersection, full coverage, and exact mirror correspondence of solution.
 */
export function validateMirrorLevel(level) {
  const problems = [];
  const sym = level.symmetry;
  if (!sym) {
    problems.push('missing symmetry configuration');
    return problems;
  }

  // Every wall must be symmetric across the axis so playable cells remain mirrorable.
  for (let i = 0; i < level.w * level.h; i++) {
    if (!level.walls[i]) continue;
    const m = reflectCell(level.w, level.h, i, sym);
    if (m < 0 || !level.walls[m]) {
      problems.push(`wall at ${i} has no symmetric counterpart (mirror=${m})`);
    }
  }

  // Verify every colour belongs to a symmetry pair and dots mirror cleanly.
  const coveredColors = new Set();
  for (const [a, b] of sym.pairs) {
    if (a < 0 || b < 0 || a >= level.colors || b >= level.colors) {
      problems.push(`invalid pair [${a}, ${b}]`);
      continue;
    }
    coveredColors.add(a);
    coveredColors.add(b);

    const dotsA = level.dotCells[a] || [];
    const dotsB = level.dotCells[b] || [];
    if (dotsA.length !== dotsB.length) {
      problems.push(`dot count mismatch for pair [${a}, ${b}]`);
      continue;
    }
    const mirroredDots = dotsA.map((d) => reflectCell(level.w, level.h, d, sym));
    if (mirroredDots.some((d) => d < 0)) {
      problems.push(`pair [${a}, ${b}] has dot reflecting out of bounds`);
      continue;
    }
    const bSet = new Set(dotsB);
    if (mirroredDots.some((d) => !bSet.has(d))) {
      problems.push(`dots of colour ${a} do not reflect onto dots of colour ${b}`);
    }

    const solA = level.solution[a] || [];
    const solB = level.solution[b] || [];
    const check = areStrandsMirrored(level.w, level.h, solA, solB, sym);
    if (!check.ok) {
      problems.push(`solution strands [${a}, ${b}] are not mirror reflections`);
    }
  }

  for (let c = 0; c < level.colors; c++) {
    if (!coveredColors.has(c)) problems.push(`colour ${c} is not assigned to any symmetry pair`);
  }

  // Check solution occupancy, walls, adjacency, and full coverage.
  const seen = new Set();
  for (let c = 0; c < level.solution.length; c++) {
    const seg = level.solution[c];
    if (seg.length < 2) problems.push(`colour ${c}: solution too short`);
    for (let i = 0; i < seg.length; i++) {
      const cell = seg[i];
      if (seen.has(cell)) problems.push(`colour ${c}: duplicate cell ${cell}`);
      seen.add(cell);
      if (level.walls[cell]) problems.push(`colour ${c}: cell ${cell} is on a wall`);
      if (i > 0 && !areAdjacent(level.w, seg[i - 1], cell)) {
        problems.push(`colour ${c}: cells ${seg[i - 1]} and ${cell} are not adjacent`);
      }
    }
    const dotSet = new Set(level.dotCells[c]);
    if (dotSet.size < 2) problems.push(`colour ${c}: needs at least 2 dots`);
    if (!dotSet.has(seg[0]) || !dotSet.has(seg[seg.length - 1])) {
      problems.push(`colour ${c}: solution endpoints must match its dots`);
    }
    for (const p of level.prefill[c] || []) {
      if (!seg.includes(p)) problems.push(`colour ${c}: prefill cell ${p} not on solution`);
    }
  }

  for (let i = 0; i < level.w * level.h; i++) {
    if (!level.walls[i] && !seen.has(i)) problems.push(`playable cell ${i} not covered`);
  }

  return problems;
}

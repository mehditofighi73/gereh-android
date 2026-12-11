import { neighborsOf } from './grid.js';

export const DEFAULT_NODE_CAP = 400_000;

/**
 * Search for ways to finish the board starting from the strands that are
 * already drawn (they are kept as-is and only extended).
 *
 * A finished board is a set of vertex-disjoint paths, one per colour, where
 * every path starts on one of the colour's dots, passes through all of that
 * colour's dots and ends on the last one it reaches, and every playable cell
 * is covered. This mirrors the rules in state.js / validate.js.
 *
 * Returns { solutions, exhausted, nodes }:
 *   solutions – up to `limit` completions, each an array (per colour) of
 *               ordered cells that begins with the strand drawn so far;
 *   exhausted – true when the whole search space was covered, so a result
 *               with fewer than `limit` solutions is a proof, not a guess.
 */
export function searchCompletions(state, options = {}) {
  const { limit = 1, nodeCap = DEFAULT_NODE_CAP, strands = state.strands } = options;
  const { w, h, colors: K, walls, dots, dotCells } = state;
  const N = w * h;

  const occ = new Int16Array(N).fill(-1);
  for (let i = 0; i < N; i++) if (walls[i]) occ[i] = -2;
  const onPath = new Uint8Array(N);
  const paths = [];
  const initTip = new Int32Array(K).fill(-1);
  const need = new Int16Array(K);
  const visitedAtStart = new Int16Array(K);
  // Position of every dot inside its colour's dot list; used to count a path and its reverse once.
  const dotIndex = new Int16Array(N).fill(-1);
  const startIdx = new Int16Array(K).fill(-1);

  for (let c = 0; c < K; c++) {
    const strand = strands[c] || [];
    paths.push(strand.slice());
    need[c] = dotCells[c].length;
    dotCells[c].forEach((d, i) => {
      dotIndex[d] = i;
    });
    for (const cell of strand) {
      occ[cell] = c;
      onPath[cell] = 1;
    }
    visitedAtStart[c] = dotCells[c].filter((d) => onPath[d]).length;
    if (strand.length && visitedAtStart[c] < need[c]) initTip[c] = strand[strand.length - 1];
  }
  // Dots that are not drawn yet are reserved for their own colour.
  for (let c = 0; c < K; c++) for (const d of dotCells[c]) if (occ[d] === -1) occ[d] = c;

  const nb = Array.from({ length: N }, (_, i) => neighborsOf(w, h, i, walls));
  let freeLeft = 0;
  for (let i = 0; i < N; i++) if (occ[i] === -1) freeLeft++;

  const solutions = [];
  const seen = new Set(); // completions that colour the board identically count once
  let nodes = 0;
  let aborted = false;
  const done = () => aborted || solutions.length >= limit;

  // A free cell with fewer than two usable neighbours can never be covered.
  function stuck(from) {
    for (let i = 0; i < N; i++) {
      if (occ[i] !== -1) continue;
      let usable = 0;
      for (const j of nb[i]) {
        const o = occ[j];
        if (o === -1) usable++;
        else if (o >= from && ((dots[j] >= 0 && !onPath[j]) || j === initTip[o])) usable++;
      }
      if (usable < 2) return true;
    }
    return false;
  }

  function finishColor(c) {
    if (c + 1 === K) {
      if (freeLeft === 0) {
        const key = occ.join(',');
        if (!seen.has(key)) {
          seen.add(key);
          solutions.push(paths.map((p) => p.slice()));
        }
      }
      return;
    }
    if (stuck(c + 1)) return;
    startColor(c + 1);
  }

  function startColor(c) {
    if (paths[c].length) {
      if (visitedAtStart[c] >= need[c]) finishColor(c);
      else walk(c, paths[c][paths[c].length - 1], visitedAtStart[c]);
      return;
    }
    for (const d of dotCells[c]) {
      onPath[d] = 1;
      paths[c].push(d);
      startIdx[c] = dotIndex[d];
      if (need[c] <= 1) finishColor(c);
      else walk(c, d, 1);
      startIdx[c] = -1;
      paths[c].pop();
      onPath[d] = 0;
      if (done()) return;
    }
  }

  function walk(c, pos, visited) {
    if (done()) return;
    if (++nodes > nodeCap) {
      aborted = true;
      return;
    }
    for (const j of nb[pos]) {
      if (onPath[j]) continue;
      if (occ[j] === -1) {
        occ[j] = c;
        onPath[j] = 1;
        freeLeft--;
        paths[c].push(j);
        walk(c, j, visited);
        paths[c].pop();
        freeLeft++;
        onPath[j] = 0;
        occ[j] = -1;
      } else if (occ[j] === c && dots[j] >= 0) {
        // A path that ends on a lower-numbered dot than it started on is the reverse of one already counted.
        if (visited + 1 === need[c] && startIdx[c] >= 0 && dotIndex[j] < startIdx[c]) continue;
        onPath[j] = 1;
        paths[c].push(j);
        if (visited + 1 === need[c]) finishColor(c);
        else walk(c, j, visited + 1);
        paths[c].pop();
        onPath[j] = 0;
      }
      if (done()) return;
    }
  }

  if (K > 0 && !stuck(0)) startColor(0);
  return { solutions, exhausted: !aborted && solutions.length < limit, nodes };
}

/** Number of distinct completions (capped at `limit`) from the current strands. */
export function countCompletions(state, limit = 2, nodeCap = DEFAULT_NODE_CAP) {
  const { solutions, exhausted } = searchCompletions(state, { limit, nodeCap });
  return { count: solutions.length, exhausted };
}

import { areAdjacent } from './grid.js';
import { partnerColorOf, reflectCell, reflectPath } from './symmetry.js';

/**
 * Runtime game state.
 *
 * A colour's strand is an ordered list of cells. Its first cell is always one
 * of that colour's dots (the anchor). Strands grow from the tip, and a stroke
 * always begins on a dot — pressing never mutates anything, so a stray tap can
 * never destroy a finished line.
 */
export function createState(level) {
  const state = {
    level,
    w: level.w,
    h: level.h,
    colors: level.colors,
    walls: level.walls,
    dots: level.dots,
    dotCells: level.dotCells,
    prefill: level.prefill,
    bridges: level.bridges || new Uint8Array(level.w * level.h),
    bridgeCells: level.bridgeCells || [],
    symmetry: level.symmetry || null,
    strands: level.prefill.map((p) => p.slice()),
    occupancy: new Int16Array(level.w * level.h).fill(-1),
    // Second strand crossing a bridge cell (occupancy holds the first).
    bridgeSecond: new Int16Array(level.w * level.h).fill(-1),
    history: [],
    future: [],
    moves: 0,
    pending: null,
    sealed: false,
    sealedTip: null,
    solved: false,
  };
  rebuildOccupancy(state);
  return state;
}

export function rebuildOccupancy(state) {
  state.occupancy.fill(-1);
  if (state.bridgeSecond) state.bridgeSecond.fill(-1);
  for (let c = 0; c < state.colors; c++) {
    for (const cell of state.strands[c]) {
      if (state.occupancy[cell] === -1 || state.occupancy[cell] === c) {
        state.occupancy[cell] = c;
      } else if (state.bridges?.[cell] && state.bridgeSecond) {
        state.bridgeSecond[cell] = c;
      }
    }
  }
}

/** Owners of a cell: one colour normally, two on a crossed bridge. */
export function cellOwners(state, cell) {
  const owners = [];
  if (state.occupancy[cell] >= 0) owners.push(state.occupancy[cell]);
  if (state.bridgeSecond && state.bridgeSecond[cell] >= 0) {
    owners.push(state.bridgeSecond[cell]);
  }
  return owners;
}

function axisBetween(state, a, b) {
  return a % state.w === b % state.w ? 'v' : 'h';
}

/**
 * How a strand passes a cell: 'h'/'v' when straight through, 'turn',
 * 'tip' when the cell is the strand end, null when not on the strand.
 */
export function strandPassageAxis(state, color, cell) {
  const strand = state.strands[color];
  const i = strand.indexOf(cell);
  if (i < 0) return null;
  if (i === strand.length - 1) return 'tip';
  if (i === 0) return 'tip';
  const axisIn = axisBetween(state, strand[i - 1], cell);
  const axisOut = axisBetween(state, cell, strand[i + 1]);
  return axisIn === axisOut ? axisIn : 'turn';
}

export function cloneStrands(strands) {
  return strands.map((s) => s.slice());
}

function snapshot(state) {
  return { strands: cloneStrands(state.strands), moves: state.moves };
}

function pushHistory(state) {
  state.history.push(snapshot(state));
  if (state.history.length > 250) state.history.shift();
  state.future.length = 0;
}

export function undo(state) {
  if (!state.history.length) return false;
  const snap = state.history.pop();
  state.future.push(snapshot(state));
  state.strands = cloneStrands(snap.strands);
  state.moves = snap.moves;
  state.pending = null;
  state.sealed = false;
  state.sealedTip = null;
  state.solved = false;
  rebuildOccupancy(state);
  return true;
}

export function redo(state) {
  if (!state.future.length) return false;
  const snap = state.future.pop();
  state.history.push(snapshot(state));
  state.strands = cloneStrands(snap.strands);
  state.moves = snap.moves;
  state.pending = null;
  state.sealed = false;
  state.sealedTip = null;
  state.solved = false;
  rebuildOccupancy(state);
  return true;
}

export function resetStrands(state) {
  pushHistory(state);
  state.strands = state.prefill.map((p) => p.slice());
  state.moves = 0;
  state.pending = null;
  state.sealed = false;
  state.sealedTip = null;
  state.solved = false;
  rebuildOccupancy(state);
}

/**
 * Apply a complete, validated solution strand as one undoable action.
 * `cells` contains only the cells to append (or the whole path for an empty strand).
 */
export function applyStrandCompletion(state, color, cells) {
  if (!state || !Number.isInteger(color) || color < 0 || color >= state.colors) return false;
  if (!Array.isArray(cells) || !cells.length || state.pending) return false;

  const current = state.strands[color] || [];
  const path = current.concat(cells);
  if (path.length < 2 || state.dots[path[0]] !== color || state.dots[path[path.length - 1]] !== color) return false;

  const visited = new Set();
  for (let i = 0; i < path.length; i++) {
    const cell = path[i];
    if (!Number.isInteger(cell) || cell < 0 || cell >= state.w * state.h) return false;
    if (visited.has(cell) || state.walls[cell]) return false;
    visited.add(cell);
    if (i > 0 && !areAdjacent(state.w, path[i - 1], cell)) return false;
    const dotOwner = state.dots[cell];
    if (dotOwner >= 0 && dotOwner !== color) return false;
    const owner = state.occupancy[cell];
    if (owner >= 0 && owner !== color && !state.bridges?.[cell]) return false;
    if (state.bridges?.[cell] && state.bridgeSecond?.[cell] >= 0
        && state.bridgeSecond[cell] !== color) return false;
    for (let other = 0; other < state.colors; other++) {
      if (other !== color && state.prefill[other]?.includes(cell)) return false;
    }
  }

  if (state.dotCells[color].some((dot) => !visited.has(dot))) return false;
  pushHistory(state);
  state.strands[color] = path;
  state.moves += Math.max(0, cells.length - (current.length ? 0 : 1));
  state.pending = null;
  state.sealed = false;
  state.sealedTip = null;
  state.solved = false;
  rebuildOccupancy(state);
  return true;
}

export function cellOwner(state, cell) {
  return state.occupancy[cell];
}

export function missingDots(state, color) {
  const set = new Set(state.strands[color]);
  return state.dotCells[color].filter((d) => !set.has(d));
}

export function isColorComplete(state, color) {
  return missingDots(state, color).length === 0;
}

export function colorAtCell(state, cell) {
  if (state.dots[cell] >= 0) return state.dots[cell];
  const owners = cellOwners(state, cell);
  if (owners.length <= 1) return owners[0] ?? -1;
  // Crossed bridge: prefer the strand that can still move (its tip is
  // here, or it is incomplete), so a press grabs the playable strand.
  for (const owner of owners) {
    const strand = state.strands[owner];
    if (strand[strand.length - 1] === cell) return owner;
  }
  for (const owner of owners) {
    if (!isColorComplete(state, owner)) return owner;
  }
  return owners[0];
}

/**
 * Press the board. Nothing is mutated yet — the strand is only rewritten once
 * the player actually drags.
 */
export function pressCell(state, cell) {
  if (!Number.isInteger(cell) || cell < 0 || cell >= state.w * state.h) return { ok: false, reason: 'out-of-bounds' };
  if (state.walls[cell]) return { ok: false, reason: 'wall' };
  const color = colorAtCell(state, cell);
  if (color < 0) return { ok: false, reason: 'empty' };
  state.sealed = false;
  state.sealedTip = null;
  state.pending = { color, cell, started: undefined };
  return { ok: true, color };
}

function targetProblem(state, color, cell) {
  if (state.walls[cell]) return 'wall';
  const dotOwner = state.dots[cell];
  if (dotOwner >= 0 && dotOwner !== color) return 'foreign-dot';
  for (let c = 0; c < state.colors; c++) {
    if (c === color) continue;
    if (state.prefill[c] && state.prefill[c].includes(cell)) return 'locked-inlay';
  }
  return null;
}

function fullMirrorPartner(state, color) {
  const sym = state.symmetry;
  if (!sym || sym.variant !== 'full') return -1;
  const partner = partnerColorOf(sym, color);
  return partner >= 0 && partner !== color ? partner : -1;
}

function mirrorStepProblem(state, color, partner, cell, mCell) {
  if (mCell < 0) return 'mirror-bounds';
  if (state.walls[mCell]) return 'mirror-wall';
  if (mCell === cell) return 'mirror-collision';
  const dotOwner = state.dots[mCell];
  if (dotOwner >= 0 && dotOwner !== partner) return 'mirror-dot';
  for (let c = 0; c < state.colors; c++) {
    if (c === color || c === partner) continue;
    if (state.prefill[c] && state.prefill[c].includes(mCell)) return 'locked-inlay';
  }
  if (state.strands[partner].includes(mCell)) return 'mirror-collision';
  if (state.strands[color].includes(mCell)) return 'mirror-collision';
  const mOwner = state.occupancy[mCell];
  if (mOwner >= 0 && mOwner !== partner) return 'mirror-collision';
  if (state.occupancy[cell] === partner) return 'mirror-collision';
  return null;
}

function validateMirroredStartPath(state, color, partner, primaryPath) {
  const reflected = reflectPath(state.w, state.h, primaryPath, state.symmetry);
  if (!reflected.ok) return { ok: false, reason: reflected.reason || 'mirror-bounds' };
  const mPath = reflected.path;
  const primarySet = new Set(primaryPath);
  const seen = new Set();
  for (let i = 0; i < mPath.length; i++) {
    const mCell = mPath[i];
    if (seen.has(mCell) || primarySet.has(mCell)) return { ok: false, reason: 'mirror-collision' };
    seen.add(mCell);
    if (state.walls[mCell]) return { ok: false, reason: 'mirror-wall' };
    const dotOwner = state.dots[mCell];
    if (dotOwner >= 0 && dotOwner !== partner) return { ok: false, reason: 'mirror-dot' };
    for (let c = 0; c < state.colors; c++) {
      if (c === color || c === partner) continue;
      if (state.prefill[c] && state.prefill[c].includes(mCell)) return { ok: false, reason: 'locked-inlay' };
    }
    const owner = state.occupancy[mCell];
    if (owner >= 0 && owner !== partner && owner !== color) return { ok: false, reason: 'mirror-collision' };
  }
  return { ok: true, path: mPath };
}

function applyStart(state, pending) {
  const { color, cell } = pending;
  const partner = fullMirrorPartner(state, color);
  const prefill = state.prefill[color];
  let nextPrimary;
  if (prefill && prefill.length) {
    nextPrimary = prefill.slice();
  } else {
    const strand = state.strands[color];
    const j = strand.indexOf(cell);
    if (j === -1) {
      // Starting on a dot that is not on the strand yet.
      nextPrimary = [cell];
    } else if (j === 0) {
      // Already anchored here — a finished line restarts from this dot.
      nextPrimary = isColorComplete(state, color) ? [cell] : strand.slice();
    } else {
      const isDot = state.dots[cell] === color;
      if (isDot) {
        // Grabbed the far dot: redraw the line from this end.
        nextPrimary = [cell];
      } else {
        // Grabbed the middle of a line: keep the anchored prefix.
        nextPrimary = strand.slice(0, j + 1);
      }
    }
  }

  if (partner >= 0) {
    const mirrored = validateMirroredStartPath(state, color, partner, nextPrimary);
    if (!mirrored.ok) return { ok: false, reason: mirrored.reason };
    state.strands[color] = nextPrimary;
    state.strands[partner] = mirrored.path;
    return { ok: true, tip: nextPrimary[nextPrimary.length - 1] };
  }

  state.strands[color] = nextPrimary;
  return { ok: true, tip: nextPrimary[nextPrimary.length - 1] };
}

/**
 * Reopen a stroke only when the pointer reaches a legal next cell adjacent
 * to the exact tip where the wall collision occurred.
 */
export function reopenStroke(state, cell) {
  if (!state.pending || !state.sealed) return false;
  if (!Number.isInteger(cell) || cell < 0 || cell >= state.w * state.h) return false;
  const color = state.pending.color;
  const strand = state.strands[color];
  const tip = state.sealedTip ?? strand[strand.length - 1];
  if (!areAdjacent(state.w, tip, cell)) return false;
  if (targetProblem(state, color, cell)) return false;
  if (isColorComplete(state, color)) return false;

  const selfIndex = strand.indexOf(cell);
  if (selfIndex >= 0 && selfIndex !== strand.length - 2) return false;
  if (selfIndex === strand.length - 2) {
    const prefill = state.prefill[color];
    if (prefill && prefill.length && selfIndex + 1 < prefill.length) return false;
    const partner = fullMirrorPartner(state, color);
    if (partner >= 0) {
      const pPrefill = state.prefill[partner];
      if (pPrefill && pPrefill.length && selfIndex + 1 < pPrefill.length) return false;
    }
  } else {
    const owner = state.occupancy[cell];
    if (owner >= 0 && owner !== color && !state.bridges?.[cell]) return false;
    const partner = fullMirrorPartner(state, color);
    if (partner >= 0) {
      const mCell = reflectCell(state.w, state.h, cell, state.symmetry);
      if (mirrorStepProblem(state, color, partner, cell, mCell)) return false;
    }
  }

  state.sealed = false;
  state.sealedTip = null;
  return true;
}

/** Drag to a cell. */
export function dragTo(state, cell) {
  const pending = state.pending;
  if (!pending) return { ok: false, reason: 'no-stroke' };
  if (!Number.isInteger(cell) || cell < 0 || cell >= state.w * state.h) return { ok: false, reason: 'out-of-bounds' };
  const color = pending.color;
  const partner = fullMirrorPartner(state, color);

  if (!pending.started) {
    // Still on the pressed cell — wait for a real movement.
    if (cell === pending.cell) return { ok: true, noop: true };

    const prefill = state.prefill[color];
    const origin = prefill && prefill.length ? prefill[prefill.length - 1] : pending.cell;
    if (cell !== origin && !areAdjacent(state.w, origin, cell)) {
      return { ok: false, reason: 'not-adjacent' };
    }

    // Validate full-symmetry start before pushing history so invalid setups never mutate state.
    if (partner >= 0) {
      const snapStrands = cloneStrands(state.strands);
      const startRes = applyStart(state, pending);
      if (!startRes.ok) {
        state.strands = snapStrands;
        rebuildOccupancy(state);
        return { ok: false, reason: startRes.reason };
      }
      const nextStrands = cloneStrands(state.strands);
      state.strands = snapStrands;
      rebuildOccupancy(state);
      pushHistory(state);
      state.strands = nextStrands;
      rebuildOccupancy(state);
      pending.started = true;
    } else {
      // Commit the stroke start before reporting a blocked first destination.
      // This lets a player recover from a wall hit without lifting their finger.
      pushHistory(state);
      applyStart(state, pending);
      rebuildOccupancy(state);
      pending.started = true;
    }
  }

  const strand = state.strands[color];
  const tip = strand[strand.length - 1];

  // A strand on a bridge must leave straight through (or retrace back):
  // turning on the bridge would collide with the crossing strand.
  if (state.bridges?.[tip] && strand.length >= 2
      && cell !== strand[strand.length - 2]
      && areAdjacent(state.w, tip, cell)
      && axisBetween(state, strand[strand.length - 2], tip)
        !== axisBetween(state, tip, cell)) {
    return { ok: false, reason: 'bridge-turn' };
  }

  // Pointer interpolation may pass back over the blocked tip before reaching
  // a legal alternate neighbour; that sample must not keep the stroke locked.
  if (state.sealed && cell === tip) return { ok: true, noop: true };
  if (state.sealed) return { ok: false, reason: 'sealed' };
  if (cell === tip) return { ok: true, noop: true };
  if (!areAdjacent(state.w, tip, cell)) return { ok: false, reason: 'not-adjacent' };
  if (state.walls[cell]) {
    state.sealed = true;
    state.sealedTip = tip;
    return { ok: false, reason: 'wall' };
  }

  const dotOwner = state.dots[cell];
  if (dotOwner >= 0 && dotOwner !== color) return { ok: false, reason: 'foreign-dot' };

  for (let c = 0; c < state.colors; c++) {
    if (c === color || c === partner) continue;
    if (state.prefill[c] && state.prefill[c].includes(cell)) return { ok: false, reason: 'locked-inlay' };
  }

  const selfIndex = strand.indexOf(cell);
  if (selfIndex >= 0) {
    if (selfIndex === strand.length - 2) {
      const prefill = state.prefill[color];
      const next = strand.slice(0, selfIndex + 1);
      if (prefill && prefill.length && next.length < prefill.length) {
        return { ok: false, reason: 'locked-inlay' };
      }
      if (partner >= 0) {
        const pPrefill = state.prefill[partner];
        if (pPrefill && pPrefill.length && next.length < pPrefill.length) {
          return { ok: false, reason: 'locked-inlay' };
        }
        const pNext = state.strands[partner].slice(0, selfIndex + 1);
        state.strands[partner] = pNext;
      }
      state.strands[color] = next;
      state.moves++;
      rebuildOccupancy(state);
      return partner >= 0 ? { ok: true, retrace: true, mirrored: true } : { ok: true, retrace: true };
    }
    return { ok: false, reason: 'self-overlap' };
  }

  if (isColorComplete(state, color)) return { ok: false, reason: 'complete' };

  if (partner >= 0) {
    const mCell = reflectCell(state.w, state.h, cell, state.symmetry);
    const problem = mirrorStepProblem(state, color, partner, cell, mCell);
    if (problem) {
      if (problem === 'mirror-wall') {
        state.sealed = true;
        state.sealedTip = tip;
      }
      return { ok: false, reason: problem, mirrorCell: mCell };
    }
    const owner = state.occupancy[cell];
    if (owner >= 0 && owner !== partner) {
      const other = state.strands[owner];
      const k = other.indexOf(cell);
      if (k <= 0) return { ok: false, reason: 'foreign-dot' };
      return { ok: false, reason: 'mirror-collision', mirrorCell: mCell };
    }
    state.strands[color] = strand.concat(cell);
    state.strands[partner] = state.strands[partner].concat(mCell);
    state.moves++;
    rebuildOccupancy(state);
    return { ok: true, mirrored: true, mirrorCell: mCell };
  }

  const owner = state.occupancy[cell];
  if (owner >= 0 && owner !== color) {
    if (state.bridges?.[cell]) {
      // Crossing: allowed only over a strand that already passes
      // straight through perpendicular to our entry axis, and only
      // while the second slot is free.
      const passage = strandPassageAxis(state, owner, cell);
      const entryAxis = axisBetween(state, tip, cell);
      if (state.bridgeSecond[cell] >= 0) return { ok: false, reason: 'bridge-full' };
      if (passage === 'tip' || passage === 'turn' || passage === null) {
        return { ok: false, reason: 'bridge-blocked' };
      }
      if (passage === entryAxis) return { ok: false, reason: 'bridge-axis' };
      // fall through: cross without truncating the other strand
    } else {
      const other = state.strands[owner];
      const k = other.indexOf(cell);
      if (k <= 0) return { ok: false, reason: 'foreign-dot' };
      state.strands[owner] = other.slice(0, k);
    }
  }

  state.strands[color] = strand.concat(cell);
  state.moves++;
  rebuildOccupancy(state);
  return { ok: true };
}

export function endStroke(state) {
  state.pending = null;
  state.sealed = false;
  state.sealedTip = null;
}

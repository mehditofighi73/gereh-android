import test from 'node:test';
import assert from 'node:assert/strict';
import { BRIDGE_LEVELS } from '../src/data/bridge-levels.js';
import { normalizeLevel, validateLevel } from '../src/core/level.js';
import { createState, rebuildOccupancy, pressCell, dragTo, endStroke } from '../src/core/state.js';
import { checkSolved } from '../src/core/validate.js';
import { searchCompletions } from '../src/core/solver.js';

test('bridge pack has 12 graded levels, all structurally valid', () => {
  assert.equal(BRIDGE_LEVELS.length, 12);
  const ids = new Set(BRIDGE_LEVELS.map((d) => d.id));
  assert.equal(ids.size, 12);
  for (const def of BRIDGE_LEVELS) {
    assert.ok(def.bridges.length >= 1, def.id);
    assert.ok(def.name.fa && def.name.en, def.id);
    assert.deepEqual(validateLevel(normalizeLevel(def)), [], def.id);
  }
  const sizes = BRIDGE_LEVELS.map((d) => d.w);
  assert.deepEqual(sizes, [...sizes].sort((a, b) => a - b));
});

test('every bridge level: stored solution solves and solver finds a completion', () => {
  for (const def of BRIDGE_LEVELS) {
    const level = normalizeLevel(def);
    const state = createState(level);
    state.strands = level.solution.map((p) => p.slice());
    rebuildOccupancy(state);
    assert.equal(checkSolved(state).solved, true, def.id);
    const { solutions } = searchCompletions(createState(level), { limit: 1, nodeCap: 400000 });
    assert.ok(solutions.length >= 1, `${def.id} solver found no completion`);
  }
});

test('every bridge level has a solver-proven unique solution', () => {
  for (const def of BRIDGE_LEVELS) {
    const level = normalizeLevel(def);
    const { solutions, exhausted, nodes } = searchCompletions(
      createState(level), { limit: 3, nodeCap: 400000 },
    );
    assert.equal(solutions.length, 1,
      `${def.id}: expected 1 solution, got ${solutions.length} (nodes=${nodes})`);
    assert.equal(exhausted, true,
      `${def.id}: search not exhausted, uniqueness unproven (nodes=${nodes})`);
  }
});

test('crossing rules: straight through allowed, turning and same-axis blocked', () => {
  const def = BRIDGE_LEVELS[0];
  const level = normalizeLevel(def);
  const bridge = level.bridgeCells[0];
  // Identify the two solution strands crossing the bridge and their axes.
  const crossing = level.solution
    .map((path, c) => ({ path, c, i: path.indexOf(bridge) }))
    .filter(({ i }) => i > 0);
  assert.equal(crossing.length, 2);
  const [a, b] = crossing;

  // Draw strand A fully, then strand B up to the bridge and across it.
  const state = createState(level);
  state.strands[a.c] = a.path.slice();
  rebuildOccupancy(state);
  const bStart = b.path[0];
  assert.equal(pressCell(state, bStart).ok, true);
  for (const cell of b.path.slice(1, b.i + 2)) {
    const res = dragTo(state, cell);
    assert.equal(res.ok, true, `crossing step to ${cell}: ${res.reason || ''}`);
  }
  endStroke(state);
  assert.equal(state.bridgeSecond[bridge], b.c);

  // Turning on the bridge is rejected.
  const state2 = createState(level);
  state2.strands[a.c] = a.path.slice();
  rebuildOccupancy(state2);
  pressCell(state2, bStart);
  for (const cell of b.path.slice(1, b.i + 1)) dragTo(state2, cell);
  const bx = bridge % level.w;
  const by = Math.floor(bridge / level.w);
  const entry = b.path[b.i - 1];
  const turnCandidates = [[bx + 1, by], [bx - 1, by], [bx, by + 1], [bx, by - 1]]
    .filter(([x, y]) => x >= 0 && y >= 0 && x < level.w && y < level.h)
    .map(([x, y]) => y * level.w + x)
    .filter((cell) => cell !== entry && cell !== b.path[b.i + 1]);
  const turn = dragTo(state2, turnCandidates[0]);
  assert.equal(turn.ok, false);
  assert.equal(turn.reason, 'bridge-turn');
  endStroke(state2);

  // A bridge crossed by only one strand is not solved.
  const state3 = createState(level);
  state3.strands = level.solution.map((p) => p.slice());
  state3.strands[b.c] = b.path.slice(0, b.i); // stop before the bridge
  rebuildOccupancy(state3);
  const result = checkSolved(state3);
  assert.equal(result.solved, false);
  assert.ok(result.bridgeViolations.includes(bridge));
});

test('bridge progress round-trips through backup validation', async () => {
  const { createStore, parseBackupJson } = await import('../src/store.js');
  const memory = new Map();
  const storage = {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, v),
    removeItem: (k) => memory.delete(k),
  };
  const store = createStore(storage);
  store.recordBridge('bridge-01', { time: 12345, moves: 20, stars: 3 });
  assert.equal(store.isBridgeDone('bridge-01'), true);
  const exported = store.exportData();
  assert.equal(exported.progress.bridge['bridge-01'].stars, 3);
  const parsed = parseBackupJson(JSON.stringify(exported));
  assert.ok(parsed);
  assert.equal(parsed.progress.bridge['bridge-01'].done, true);
});

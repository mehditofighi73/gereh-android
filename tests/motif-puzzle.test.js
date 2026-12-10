import test from 'node:test';
import assert from 'node:assert/strict';
import { createPuzzleFromMotif } from '../src/core/motif-puzzle.js';
import { validateStudioLevel, decodeStudioCode } from '../src/core/studio.js';

const sample = {
  schema: 1,
  symmetry: 8,
  reflect: true,
  color: '#d6a84b',
  width: 3,
  points: [[0.28, 0.18], [0.72, 0.5], [0.38, 0.84]],
};

test('a valid radial motif projects into a validated playable Studio puzzle', () => {
  const result = createPuzzleFromMotif(sample, { w: 8, h: 8, colors: 4, seed: 20261210, budgetMs: 1200 });
  assert.equal(result.ok, true, result.error);
  assert.equal(validateStudioLevel(result.level).valid, true);
  assert.equal(result.level.w, 8);
  assert.equal(result.level.h, 8);
  assert.ok(result.level.walls.length > 0);
  assert.equal(decodeStudioCode(result.code).ok, true);
});

test('motif projection is deterministic for the same motif and seed', () => {
  const a = createPuzzleFromMotif(sample, { w: 8, h: 8, colors: 3, seed: 20261211, budgetMs: 1200 });
  const b = createPuzzleFromMotif(sample, { w: 8, h: 8, colors: 3, seed: 20261211, budgetMs: 1200 });
  assert.equal(a.ok, b.ok);
  if (a.ok && b.ok) {
    assert.deepEqual(a.level.walls, b.level.walls);
    assert.deepEqual(a.level.solution, b.level.solution);
  }
});

test('motif projection rejects invalid geometry and unsupported board settings', () => {
  assert.equal(createPuzzleFromMotif({ ...sample, symmetry: 7 }).ok, false);
  assert.equal(createPuzzleFromMotif(sample, { w: 9, h: 9 }).ok, false);
});

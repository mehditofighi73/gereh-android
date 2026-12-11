import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.js';
import { hamiltonianPath } from '../src/core/generator.js';

test('Hamiltonian search stops when its generation deadline expires mid-attempt', () => {
  const originalNow = Date.now;
  let calls = 0;
  Date.now = () => (++calls >= 3 ? 10 : 0);
  try {
    const stats = { attempts: 0, iters: 0 };
    const free = Array.from({ length: 49 }, (_, index) => index);
    const path = hamiltonianPath(7, 7, free, createRng(12345), stats, 5);
    assert.equal(path, null);
    assert.equal(stats.attempts, 1);
    assert.ok(stats.iters <= 32, 'search should stop at the first periodic deadline check');
  } finally {
    Date.now = originalNow;
  }
});

test('Hamiltonian search still returns a complete path when no deadline is supplied', () => {
  const free = Array.from({ length: 25 }, (_, index) => index);
  const path = hamiltonianPath(5, 5, free, createRng(20261211));
  assert.ok(path);
  assert.equal(path.length, free.length);
  assert.equal(new Set(path).size, free.length);
});

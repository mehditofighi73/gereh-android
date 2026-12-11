import test from 'node:test';
import assert from 'node:assert/strict';
import { interpolateCellPath } from '../src/core/drag-path.js';

test('interpolates horizontal and vertical pointer jumps through every cell', () => {
  assert.deepEqual(interpolateCellPath(1, 5, 4), [2, 3, 4, 5]);
  assert.deepEqual(interpolateCellPath(1, 13, 4), [5, 9, 13]);
});

test('diagonal jumps are expanded into orthogonally adjacent cells', () => {
  const path = interpolateCellPath(0, 10, 4);
  assert.equal(path.at(-1), 10);
  const all = [0, ...path];
  for (let i = 1; i < all.length; i++) {
    const dx = Math.abs((all[i] % 4) - (all[i - 1] % 4));
    const dy = Math.abs(Math.floor(all[i] / 4) - Math.floor(all[i - 1] / 4));
    assert.equal(dx + dy, 1);
  }
});

test('same-cell and invalid-cell inputs do not create movement', () => {
  assert.deepEqual(interpolateCellPath(3, 3, 4), []);
  assert.deepEqual(interpolateCellPath(-1, 3, 4), []);
  assert.throws(() => interpolateCellPath(0, 3, 0), RangeError);
});

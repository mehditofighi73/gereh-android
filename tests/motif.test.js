import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateMotif,
  expandMotif,
  encodeMotifCode,
  decodeMotifCode,
} from '../src/core/motif.js';

const sample = {
  schema: 1,
  symmetry: 5,
  reflect: false,
  color: '#d6a84b',
  width: 3,
  points: [[0.35, 0.2], [0.7, 0.55], [0.45, 0.82]],
};

test('five-, eight-, and ten-fold motifs expand to the selected rotational copy count', () => {
  for (const symmetry of [5, 8, 10]) {
    const result = expandMotif({ ...sample, symmetry });
    assert.equal(result.length, symmetry);
    assert.equal(result[0].length, sample.points.length);
    const angle = (Math.PI * 2) / symmetry;
    const [x, y] = result[0][0];
    const [nextX, nextY] = result[1][0];
    const dx = x - 0.5, dy = y - 0.5;
    assert.ok(Math.abs(nextX - (0.5 + dx * Math.cos(angle) - dy * Math.sin(angle))) < 1e-5);
    assert.ok(Math.abs(nextY - (0.5 + dx * Math.sin(angle) + dy * Math.cos(angle))) < 1e-5);
    for (const path of result) for (const [x, y] of path) {
      assert.ok(x >= 0 && x <= 1);
      assert.ok(y >= 0 && y <= 1);
    }
  }
});

test('reflection creates a mirrored copy in every rotational sector', () => {
  const plain = expandMotif(sample);
  const mirrored = expandMotif({ ...sample, reflect: true });
  assert.equal(plain.length, 5);
  assert.equal(mirrored.length, 10);
  assert.notDeepEqual(mirrored[0], mirrored[1]);
});

test('motif validator rejects malformed, out-of-wedge, and oversized geometry', () => {
  assert.equal(validateMotif(sample).valid, true);
  assert.equal(validateMotif({ ...sample, symmetry: 7 }).valid, false);
  assert.equal(validateMotif({ ...sample, points: [[0.5, 1.2], [0.7, 0.5]] }).valid, false);
  assert.equal(validateMotif({ ...sample, points: [[0.5, 0.5]] }).valid, false);
  assert.equal(validateMotif({ ...sample, points: [[0.5, 0.5], [0.5, 0.5]] }).valid, false);
  assert.equal(validateMotif({ ...sample, points: Array.from({ length: 100 }, () => [0.5, 0.5]) }).valid, false);
  assert.equal(validateMotif({ ...sample, color: 'url(javascript:alert(1))' }).valid, false);
});

test('motif code round-trips and rejects malformed or oversized imports', () => {
  const code = encodeMotifCode(sample);
  const decoded = decodeMotifCode(code);
  assert.equal(decoded.ok, true);
  assert.deepEqual(decoded.motif, sample);
  assert.equal(decodeMotifCode('bad-code').ok, false);
  assert.equal(decodeMotifCode('M1-' + 'A'.repeat(5000)).ok, false);
});

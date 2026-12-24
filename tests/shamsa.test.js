import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mirrorPoints,
  buildInspirationStrokes,
  buildVictoryShamsaSvg,
  SHAMSA_PALETTES,
} from '../src/core/shamsa.js';

test('mirrorPoints generates exact dihedral count and preserves radius', () => {
  const pts = mirrorPoints(0.5, 0.25, 8, 0, 0, true);
  assert.equal(pts.length, 16);
  const r0 = Math.hypot(0.5, 0.25);
  for (const [x, y] of pts) {
    assert.ok(Math.abs(Math.hypot(x, y) - r0) < 1e-9);
  }
  const rotationalOnly = mirrorPoints(0.5, 0, 6, 0, 0, false);
  assert.equal(rotationalOnly.length, 6);
});

test('buildInspirationStrokes returns valid bounded strokes for every palette', () => {
  for (const pal of SHAMSA_PALETTES) {
    const strokes = buildInspirationStrokes(3, 8, pal);
    assert.ok(strokes.length >= 4);
    for (const s of strokes) {
      assert.ok(s.points.length >= 2);
      for (const [x, y] of s.points) {
        assert.ok(Number.isFinite(x) && Number.isFinite(y));
        assert.ok(Math.hypot(x, y) <= 1.05);
      }
    }
  }
});

test('buildVictoryShamsaSvg transforms a solved board into a 4-way mirrored medallion SVG', () => {
  const mockState = {
    w: 3,
    h: 3,
    colors: 2,
    strands: [
      [0, 1, 2],
      [3, 4, 5, 8, 7, 6],
    ],
    dotCells: [
      [0, 2],
      [3, 6],
    ],
  };
  const svg = buildVictoryShamsaSvg(mockState, ['#2a9d8f', '#e0a13c']);
  assert.ok(svg.startsWith('<svg'));
  assert.ok(svg.includes('win-preview--shamsa'));
  assert.ok(svg.includes('scale(-1,-1)'));
  assert.ok(svg.includes('#2a9d8f'));
  assert.ok(svg.includes('#e0a13c'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PATTERN_IDS,
  patternForColor,
  contrastInkForHex,
  samplePolyline,
  drawStrandPattern,
  drawEndpointCue,
} from '../src/render/patterns.js';
import { STRAND_COLORS } from '../src/render/theme.js';

function mockCtx() {
  const log = [];
  const ctx = new Proxy({}, {
    get: (_, name) => (...args) => log.push(name),
    set: () => true,
  });
  return { ctx, log };
}

test('every strand colour maps to a unique stable accessibility pattern', () => {
  assert.equal(new Set(PATTERN_IDS).size, PATTERN_IDS.length);
  assert.ok(PATTERN_IDS.length >= STRAND_COLORS.length);
  const used = STRAND_COLORS.map((_, i) => patternForColor(i));
  assert.equal(new Set(used).size, STRAND_COLORS.length);
  assert.equal(patternForColor(-1), PATTERN_IDS[PATTERN_IDS.length - 1]);
  assert.equal(patternForColor(PATTERN_IDS.length), PATTERN_IDS[0]);
});

test('contrastInkForHex chooses dark ink on bright strands and white ink on dark strands', () => {
  assert.equal(contrastInkForHex('#cfd3d8'), '#141824'); // ivory
  assert.equal(contrastInkForHex('#e8b23c'), '#141824'); // saffron
  assert.equal(contrastInkForHex('#3f6fd8'), '#ffffff'); // lapis
  assert.equal(contrastInkForHex('#c8384f'), '#ffffff'); // garnet
});

test('samplePolyline is prefix-stable so motifs do not shift when strands extend or retrace', () => {
  const shortLine = [[0, 0], [100, 0]];
  const longLine = [[0, 0], [100, 0], [200, 0]];
  const sShort = samplePolyline(shortLine, 20, 10);
  const sLong = samplePolyline(longLine, 20, 10);
  assert.ok(sShort.length >= 4);
  for (let i = 0; i < sShort.length; i++) {
    assert.equal(sLong[i].x, sShort[i].x);
    assert.equal(sLong[i].y, sShort[i].y);
    assert.equal(sLong[i].angle, sShort[i].angle);
  }
});

test('every pattern and endpoint cue renders cleanly with balanced canvas state', () => {
  const pts = [[10, 10], [50, 10], [50, 50], [90, 50]];
  for (let i = 0; i < PATTERN_IDS.length; i++) {
    const { ctx, log } = mockCtx();
    drawStrandPattern(ctx, pts, i, STRAND_COLORS[i % STRAND_COLORS.length], 40, { lightTheme: false });
    assert.equal(log.filter((n) => n === 'save').length, log.filter((n) => n === 'restore').length, PATTERN_IDS[i]);
    assert.ok(log.includes('stroke') || log.includes('fill') || log.includes('fillRect'), PATTERN_IDS[i]);
  }
  const { ctx, log } = mockCtx();
  drawEndpointCue(ctx, 20, 20, 10, true, STRAND_COLORS[0], '#e0a13c');
  drawEndpointCue(ctx, 60, 20, 10, false, STRAND_COLORS[0], '#e0a13c');
  assert.equal(log.filter((n) => n === 'save').length, log.filter((n) => n === 'restore').length);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { SYMBOL_IDS, drawSymbol, symbolForColor } from '../src/render/symbols.js';
import { STRAND_COLORS } from '../src/render/theme.js';

test('every strand colour gets its own symbol', () => {
  assert.equal(new Set(SYMBOL_IDS).size, SYMBOL_IDS.length);
  assert.ok(SYMBOL_IDS.length >= STRAND_COLORS.length);
  const used = STRAND_COLORS.map((_, i) => symbolForColor(i));
  assert.equal(new Set(used).size, STRAND_COLORS.length);
});

test('symbol lookup wraps for out-of-range colour indices', () => {
  assert.equal(symbolForColor(SYMBOL_IDS.length), SYMBOL_IDS[0]);
  assert.equal(symbolForColor(-1), SYMBOL_IDS[SYMBOL_IDS.length - 1]);
});

test('every symbol can be drawn and leaves the canvas state balanced', () => {
  for (let i = 0; i < SYMBOL_IDS.length; i++) {
    const log = [];
    const ctx = new Proxy({}, {
      get: (_, name) => (...args) => log.push(name),
      set: () => true,
    });
    drawSymbol(ctx, i, 50, 50, 8);
    assert.equal(log.filter((n) => n === 'save').length, log.filter((n) => n === 'restore').length, SYMBOL_IDS[i]);
    assert.ok(log.includes('fill') && log.includes('stroke'), SYMBOL_IDS[i]);
  }
});

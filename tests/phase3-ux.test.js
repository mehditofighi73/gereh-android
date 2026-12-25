import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { computeBoardProgress, formatElapsedTime } from '../src/screens/hud.js';
import { createI18n } from '../src/i18n.js';

function withMockDocument(fn) {
  const originalDocument = globalThis.document;
  globalThis.document = {
    documentElement: {},
    querySelectorAll: () => [],
    getElementById: () => null,
  };
  try {
    return fn();
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
}

test('computeBoardProgress excludes walls and clamps ratios safely', () => {
  assert.deepEqual(computeBoardProgress(null), { playable: 0, filled: 0, ratio: 0, percent: 0 });
  assert.deepEqual(computeBoardProgress({
    walls: new Uint8Array([1, 0, 0, 1]),
    occupancy: new Int16Array([-1, 0, -1, -1]),
  }), { playable: 2, filled: 1, ratio: 0.5, percent: 50 });
  assert.deepEqual(computeBoardProgress({
    walls: new Uint8Array([0, 0]),
    occupancy: new Int16Array([0, 1]),
  }), { playable: 2, filled: 2, ratio: 1, percent: 100 });
  assert.deepEqual(computeBoardProgress({
    walls: new Uint8Array([1, 1]),
    occupancy: new Int16Array([-1, -1]),
  }), { playable: 0, filled: 0, ratio: 0, percent: 0 });
});

test('formatElapsedTime formats valid durations and guards invalid inputs', () => {
  assert.equal(formatElapsedTime(0), '0:00');
  assert.equal(formatElapsedTime(-5000), '0:00');
  assert.equal(formatElapsedTime(NaN), '0:00');
  assert.equal(formatElapsedTime(9000), '0:09');
  assert.equal(formatElapsedTime(65_000), '1:05');
  assert.equal(formatElapsedTime(12 * 60_000 + 34_000), '12:34');
});

test('every data-i18n-aria-label in index.html resolves cleanly in fa and en', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.ok(!/aria-label="(back|close|menu|board|کمک دانشی)"/.test(html), 'hardcoded aria-label found');
  const keys = [...new Set([...html.matchAll(/data-i18n-aria-label="([^"]+)"/g)].map((m) => m[1]))];
  assert.ok(keys.includes('a11y.back'));
  assert.ok(keys.includes('a11y.close'));
  assert.ok(keys.includes('a11y.menu'));
  assert.ok(keys.includes('a11y.board'));
  assert.ok(keys.includes('action.knowledge'));

  withMockDocument(() => {
    for (const lang of ['fa', 'en']) {
      const i18n = createI18n({ getSetting: () => lang, setSetting() {} });
      for (const key of keys) {
        const value = i18n.t(key);
        assert.notEqual(value, key, `Missing ${lang} translation for ${key}`);
        assert.ok(value.trim().length > 0);
      }
    }
  });
});

test('UX & a11y guards: modal focus restore, stale hint clear on undo/redo, focus-visible ring', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /class="modal__panel"[^>]*tabindex="-1"/);

  const css = fs.readFileSync('styles/main.css', 'utf8');
  assert.match(css, /:focus-visible/);
  assert.match(css, /\.icon-btn__label\s*\{[^}]*text-overflow:\s*ellipsis/s);

  const app = fs.readFileSync('src/app.js', 'utf8');
  assert.ok(app.includes('lastFocusedEl = document.activeElement'));
  assert.match(app, /function doUndo\(\)\s*\{[^}]*hint = null;/s);
  assert.match(app, /function doRedo\(\)\s*\{[^}]*hint = null;/s);
  assert.ok(app.includes('computeBoardProgress(state)'));
  assert.ok(app.includes('formatElapsedTime(ms)'));
});


test('Shamsa studio exposes the reduced-motion API used by app navigation and settings', () => {
  const studio = fs.readFileSync('src/render/shamsa-canvas.js', 'utf8');
  assert.match(studio, /let explicitReducedMotion = null/);
  assert.match(studio, /if \(typeof explicitReducedMotion === 'boolean'\) return explicitReducedMotion/);
  assert.match(studio, /setReducedMotion\(value\)\s*\{/);
  assert.match(studio, /explicitReducedMotion = typeof value === 'boolean' \? value : null/);
});

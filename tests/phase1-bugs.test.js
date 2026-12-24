import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MIRROR_VARIANTS, MIRROR_LEVELS } from '../src/data/mirror-levels.js';
import { createI18n } from '../src/i18n.js';
import {
  mirrorVariantTitleKey,
  mirrorVariantBlurbKey,
  renderMirrorLevelsScreen,
} from '../src/screens/mirror.js';
import {
  exportImageDataUrl,
  sharePlainText,
  svgMarkupToPngDataUrl,
  isUserCancelledError,
} from '../src/screens/media-export.js';
import { resolveBackDestination, navigateBackFromGame } from '../src/screens/navigation.js';
import { computeBoardSize } from '../src/render/renderer.js';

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

test('1.1 every mirror variant maps to valid fa and en i18n keys (never undefined or raw key)', () => {
  withMockDocument(() => {
    for (const lang of ['fa', 'en']) {
      const i18n = createI18n({ getSetting: () => lang, setSetting() {} });
      for (const variant of MIRROR_VARIANTS) {
        const titleKey = mirrorVariantTitleKey(variant.id);
        const blurbKey = mirrorVariantBlurbKey(variant.id);
        const title = i18n.t(titleKey);
        const blurb = i18n.t(blurbKey);
        assert.notEqual(title, undefined);
        assert.notEqual(title, 'undefined');
        assert.notEqual(title, titleKey, `Missing ${lang} key: ${titleKey}`);
        assert.ok(title.trim().length > 0);
        assert.notEqual(blurb, undefined);
        assert.notEqual(blurb, 'undefined');
        assert.notEqual(blurb, blurbKey, `Missing ${lang} key: ${blurbKey}`);
        assert.ok(blurb.trim().length > 0);
      }
    }
  });
});

test('1.1 renderMirrorLevelsScreen renders localized tab labels and blurb without "undefined"', () => {
  const originalDocument = globalThis.document;
  const createdTabs = [];
  const createdCells = [];
  const elements = {
    'mirror-tabs': { innerHTML: '', appendChild: (node) => createdTabs.push(node) },
    'mirror-note': { textContent: '' },
    'mirror-stats': { innerHTML: '' },
    'mirror-progress-fill': { style: {} },
    'mirror-grid': { innerHTML: '', appendChild: (node) => createdCells.push(node) },
  };
  globalThis.document = {
    documentElement: {},
    querySelectorAll: () => [],
    getElementById: (id) => elements[id] || null,
    createElement: () => ({
      className: '',
      innerHTML: '',
      title: '',
      listeners: {},
      setAttribute() {},
      addEventListener(type, fn) { this.listeners[type] = fn; },
    }),
  };
  try {
    const i18n = createI18n({ getSetting: () => 'fa', setSetting() {} });
    const active = renderMirrorLevelsScreen({
      variantId: 'complete-half',
      variants: MIRROR_VARIANTS,
      levels: MIRROR_LEVELS,
      el: (id) => elements[id] || null,
      t: (k, v) => i18n.t(k, v),
      num: (n) => i18n.num(n),
      escapeHtml: (s) => String(s),
      isMirrorDone: () => false,
      mirrorResult: () => null,
      onSelectVariant() {},
      onStartLevel() {},
    });
    assert.equal(active, 'complete-half');
    assert.equal(createdTabs.length, MIRROR_VARIANTS.length);
    for (const tab of createdTabs) {
      assert.ok(!tab.innerHTML.includes('undefined'), `Tab contained undefined: ${tab.innerHTML}`);
    }
    assert.equal(elements['mirror-note'].textContent, i18n.t('mirror.variant.complete-half.sub'));
    assert.ok(!elements['mirror-note'].textContent.includes('undefined'));
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test('1.2 exportImageDataUrl routes native exports through shareFile and never falls back to download', async () => {
  const calls = [];
  const ok = await exportImageDataUrl('art.png', 'data:image/png;base64,AAA', {
    native: true,
    shareFile: async (name, url) => calls.push(['share', name, url]),
    download: () => calls.push(['download']),
  });
  assert.deepEqual(ok, { ok: true, method: 'share' });
  assert.deepEqual(calls, [['share', 'art.png', 'data:image/png;base64,AAA']]);

  calls.length = 0;
  const cancelled = await exportImageDataUrl('art.png', 'data:image/png;base64,AAA', {
    native: true,
    shareFile: async () => { throw new Error('Share canceled by user'); },
    download: () => calls.push(['download']),
  });
  assert.deepEqual(cancelled, { ok: false, cancelled: true });
  assert.deepEqual(calls, []);

  calls.length = 0;
  const failed = await exportImageDataUrl('art.png', 'data:image/png;base64,AAA', {
    native: true,
    shareFile: async () => { throw new Error('disk full'); },
    download: () => calls.push(['download']),
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.cancelled, false);
  assert.match(failed.error.message, /disk full/);
  assert.deepEqual(calls, []);
});

test('1.2 exportImageDataUrl uses download on web and reports failures cleanly', async () => {
  const calls = [];
  const ok = await exportImageDataUrl('art.png', 'data:image/png;base64,AAA', {
    native: false,
    shareFile: async () => calls.push(['share']),
    download: (url, name) => calls.push(['download', name, url]),
  });
  assert.deepEqual(ok, { ok: true, method: 'download' });
  assert.deepEqual(calls, [['download', 'art.png', 'data:image/png;base64,AAA']]);

  const empty = await exportImageDataUrl('art.png', '', {
    native: false,
    shareFile: async () => {},
    download: () => {},
  });
  assert.equal(empty.ok, false);
  assert.equal(empty.cancelled, false);
});

test('1.2 sharePlainText uses native @capacitor/share when native and ignores cancellation', async () => {
  const calls = [];
  const ok = await sharePlainText({ title: 'Gereh', text: 'Solved!' }, {
    native: true,
    shareNative: async (title, text) => calls.push(['native', title, text]),
    webShare: async () => calls.push(['web']),
    clipboard: async () => calls.push(['clip']),
  });
  assert.deepEqual(ok, { ok: true, method: 'share' });
  assert.deepEqual(calls, [['native', 'Gereh', 'Solved!']]);

  calls.length = 0;
  const cancelled = await sharePlainText({ title: 'Gereh', text: 'Solved!' }, {
    native: true,
    shareNative: async () => { throw new Error('User cancelled'); },
    webShare: async () => calls.push(['web']),
    clipboard: async () => calls.push(['clip']),
  });
  assert.deepEqual(cancelled, { ok: false, cancelled: true });
  assert.deepEqual(calls, []);
});

test('1.2 sharePlainText on web respects AbortError and falls back to clipboard only when unavailable or failed', async () => {
  const calls = [];
  const abortErr = Object.assign(new Error('Aborted'), { name: 'AbortError' });
  assert.equal(isUserCancelledError(abortErr), true);

  const aborted = await sharePlainText({ title: 'Gereh', text: 'Solved!' }, {
    native: false,
    shareNative: async () => {},
    webShare: async () => { throw abortErr; },
    clipboard: async () => calls.push(['clip']),
  });
  assert.deepEqual(aborted, { ok: false, cancelled: true });
  assert.deepEqual(calls, []);

  const copied = await sharePlainText({ title: 'Gereh', text: 'Solved!' }, {
    native: false,
    shareNative: async () => {},
    webShare: null,
    clipboard: async (text) => calls.push(['clip', text]),
  });
  assert.deepEqual(copied, { ok: true, method: 'clipboard' });
  assert.deepEqual(calls, [['clip', 'Solved!']]);

  const clipFail = await sharePlainText({ title: 'Gereh', text: 'Solved!' }, {
    native: false,
    shareNative: async () => {},
    webShare: null,
    clipboard: async () => { throw new Error('Permission denied'); },
  });
  assert.equal(clipFail.ok, false);
  assert.equal(clipFail.cancelled, false);
});

test('1.2 svgMarkupToPngDataUrl rejects cleanly when image decoding fails', async () => {
  class FailingImage {
    set src(_v) {
      queueMicrotask(() => this.onerror?.());
    }
  }
  await assert.rejects(
    svgMarkupToPngDataUrl('<svg></svg>', 256, { ImageCtor: FailingImage }),
    /SVG rasterization failed/,
  );

  class GoodImage {
    set src(_v) {
      queueMicrotask(() => this.onload?.());
    }
  }
  const png = await svgMarkupToPngDataUrl('<svg></svg>', 256, {
    ImageCtor: GoodImage,
    createCanvas: () => ({
      width: 0,
      height: 0,
      getContext: () => ({ drawImage() {} }),
      toDataURL: () => 'data:image/png;base64,OK',
    }),
  });
  assert.equal(png, 'data:image/png;base64,OK');
});

test('1.3 resolveBackDestination and navigateBackFromGame handle all modes consistently', () => {
  assert.equal(resolveBackDestination('campaign'), 'levels');
  assert.equal(resolveBackDestination('daily'), 'daily-hub');
  assert.equal(resolveBackDestination('live'), 'menu');
  assert.equal(resolveBackDestination('sandbox'), 'menu');
  assert.equal(resolveBackDestination('mirror'), 'mirror');
  assert.equal(resolveBackDestination('bonus'), 'profile');

  for (const [mode, expected] of [
    ['campaign', 'levels'],
    ['daily', 'daily-hub'],
    ['live', 'menu'],
    ['sandbox', 'menu'],
    ['mirror', 'mirror'],
    ['bonus', 'profile'],
  ]) {
    const called = [];
    const dest = navigateBackFromGame(mode, {
      openProfile: () => called.push('profile'),
      openMirror: () => called.push('mirror'),
      openDailyHub: () => called.push('daily-hub'),
      openMenu: () => called.push('menu'),
      openLevels: () => called.push('levels'),
    });
    assert.equal(dest, expected);
    assert.deepEqual(called, [expected]);
  }
});

test('1.4 & 1.3 & 1.2 app.js wiring guards (no wrong toast target, unified exitGameScreen, no direct downloadSvgAsPng)', () => {
  const src = fs.readFileSync('src/app.js', 'utf8');
  assert.ok(!src.includes("el('knotwork-toast') || el('workshop-toast')"), 'workshop toast must not fall back to knotwork-toast');
  assert.ok(!src.includes('function downloadSvgAsPng'), 'legacy downloadSvgAsPng should be replaced with async SVG->PNG export');
  assert.ok(!src.includes('variant.titleKey'), 'mirror tabs must not read nonexistent variant.titleKey');
  assert.ok(!src.includes('variant.blurbKey'), 'mirror note must not read nonexistent variant.blurbKey');
  assert.ok(src.includes('function exitGameScreen()'));
  const exitMatches = src.match(/exitGameScreen\(\);/g) || [];
  assert.ok(exitMatches.length >= 3, 'back-to-levels, handleBack, and win modal should all call exitGameScreen()');
});

test('1.5 computeBoardSize clamps strictly to small/360px containers and falls back cleanly when hidden', () => {
  assert.equal(computeBoardSize({ width: 0, height: 0 }), 200);
  assert.equal(computeBoardSize({ width: 332, height: 170 }), 170);
  assert.equal(computeBoardSize({ width: 332, height: 420 }), 332);
  assert.equal(computeBoardSize({ width: 150, height: 190 }), 150);

  const css = fs.readFileSync('styles/main.css', 'utf8');
  assert.match(css, /\.tutorial__stage\s*\{[^}]*overflow:\s*hidden/s);
  assert.match(css, /#tutorial-canvas\s*\{[^}]*max-width:\s*100%/s);
});

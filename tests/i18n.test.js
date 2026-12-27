import test from 'node:test';
import assert from 'node:assert/strict';
import { createI18n } from '../src/i18n.js';

test('action labels, titles and accessible names update with the selected language', () => {
  const originalDocument = globalThis.document;
  const buttons = [
    { dataset: { i18n: 'action.language', i18nTitle: 'action.language', i18nAriaLabel: 'action.language' }, setAttribute(name, value) { this[name] = value; } },
    { dataset: { i18n: 'action.about', i18nTitle: 'action.about', i18nAriaLabel: 'action.about' }, setAttribute(name, value) { this[name] = value; } },
    { dataset: { i18n: 'action.undo', i18nTitle: 'action.undo', i18nAriaLabel: 'action.undo' }, setAttribute(name, value) { this[name] = value; } },
  ];
  const languageBadge = { textContent: '' };
  let savedLanguage = 'fa';
  globalThis.document = {
    documentElement: {},
    querySelectorAll(selector) {
      if (selector === '[data-i18n]') return buttons;
      if (selector === '[data-i18n-title]') return buttons;
      if (selector === '[data-i18n-aria-label]') return buttons;
      return [];
    },
    getElementById: () => languageBadge,
  };

  try {
    const i18n = createI18n({
      getSetting: () => savedLanguage,
      setSetting: (_key, value) => { savedLanguage = value; },
    });

    assert.deepEqual(buttons.map((button) => button.textContent), ['زبان', 'درباره', 'بازگشت']);
    assert.equal(buttons[1].title, 'درباره');
    assert.equal(buttons[1]['aria-label'], 'درباره');
    assert.equal(languageBadge.textContent, 'EN');

    i18n.setLang('en');

    assert.deepEqual(buttons.map((button) => button.textContent), ['Language', 'About', 'Undo']);
    assert.equal(buttons[1].title, 'About');
    assert.equal(buttons[1]['aria-label'], 'About');
    assert.equal(languageBadge.textContent, 'فا');
    assert.equal(document.documentElement.lang, 'en');
    assert.equal(document.documentElement.dir, 'ltr');
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test('every translation key used in the app exists in both languages', async () => {
  const { readFile, readdir } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const used = new Set();
  async function scan(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await scan(path);
      else if (entry.name.endsWith('.js') && entry.name !== 'i18n.js') {
        const source = await readFile(path, 'utf8');
        for (const match of source.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) used.add(match[1]);
        for (const match of source.matchAll(/'(whatsnew\d*\.item\d)'/g)) used.add(match[1]);
      }
    }
  }
  await scan(new URL('../src', import.meta.url).pathname);
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  for (const match of html.matchAll(/data-i18n(?:-[a-z-]+)?="([a-zA-Z0-9_.]+)"/g)) used.add(match[1]);

  const strings = await readFile(new URL('../src/i18n.js', import.meta.url), 'utf8');
  const [fa, en] = strings.split('\n  en: {');
  const keysOf = (part) => new Set([...part.matchAll(/'([a-zA-Z0-9_.]+)':/g)].map((m) => m[1]));
  const faKeys = keysOf(fa);
  const enKeys = keysOf(en);
  // Keys ending in a dot are dynamic prefixes (e.g. adaptive.tier.<n>).
  const concrete = [...used].filter((key) => !key.endsWith('.'));
  assert.deepEqual(concrete.filter((key) => !faKeys.has(key)), []);
  assert.deepEqual(concrete.filter((key) => !enKeys.has(key)), []);
});

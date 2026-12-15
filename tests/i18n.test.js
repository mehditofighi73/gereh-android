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

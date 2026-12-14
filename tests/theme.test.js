import test from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, getActiveTheme } from '../src/render/theme.js';

test('the lapis reward applies a distinct dark UI and board palette', () => {
  assert.equal(getActiveTheme('dark', 'theme-lapis'), THEMES.lapis);
  assert.notEqual(THEMES.lapis.gold, THEMES.dark.gold);
  assert.notEqual(THEMES.lapis.bg0, THEMES.dark.bg0);
});

test('the midnight reward applies its own palette', () => {
  assert.equal(getActiveTheme('dark', 'theme-midnight'), THEMES.midnight);
});

test('the explicit light setting takes precedence over equipped dark skins', () => {
  assert.equal(getActiveTheme('light', 'theme-midnight'), THEMES.light);
  assert.equal(getActiveTheme('light', 'theme-lapis'), THEMES.light);
});


test('the observatory reward applies its dedicated dark palette', () => {
  assert.equal(getActiveTheme('dark', 'theme-observatory'), THEMES.observatory);
  assert.notEqual(THEMES.observatory.bg0, THEMES.dark.bg0);
});

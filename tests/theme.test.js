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

test('text colours meet WCAG AA contrast on theme backgrounds', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../styles/main.css', import.meta.url), 'utf8');
  const block = (selector) => {
    const match = css.match(new RegExp(
      selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}'));
    assert.ok(match, selector);
    return Object.fromEntries(
      [...match[1].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  };
  const parse = (value) => {
    if (value.startsWith('#')) {
      return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)).concat(1);
    }
    const parts = value.match(/[\d.]+/g).map(Number);
    return parts.length === 3 ? [...parts, 1] : parts;
  };
  const luminance = ([r, g, b]) => {
    const f = (v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (fgValue, bgValue) => {
    const fg = parse(fgValue);
    const bg = parse(bgValue);
    const composited = fg.slice(0, 3).map((v, i) => v * fg[3] + bg[i] * (1 - fg[3]));
    const [hi, lo] = [luminance(composited), luminance(bg)].sort((a, b) => b - a);
    return (hi + 0.05) / (lo + 0.05);
  };
  const themes = {
    dark: block(':root'),
    light: block("[data-theme='light']"),
    midnight: block("[data-skin='midnight']"),
    lapis: block("[data-skin='lapis']"),
    observatory: block("[data-skin='observatory']"),
  };
  for (const [name, vars] of Object.entries(themes)) {
    for (const fg of ['--ink', '--ink-soft', '--ink-faint', '--gold', '--accent']) {
      for (const bg of ['--bg', '--bg-2']) {
        assert.ok(ratio(vars[fg], vars[bg]) >= 4.5,
          `${name} ${fg} on ${bg}: ${ratio(vars[fg], vars[bg]).toFixed(2)} < 4.5`);
      }
    }
    // Text sitting on a gold fill (primary buttons/chips).
    const onGold = vars['--on-gold'] || themes.dark['--on-gold'];
    assert.ok(ratio(onGold, vars['--gold']) >= 4.5,
      `${name} --on-gold on --gold: ${ratio(onGold, vars['--gold']).toFixed(2)} < 4.5`);
  }
});

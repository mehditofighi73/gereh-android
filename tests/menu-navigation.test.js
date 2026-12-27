import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

function panelHtml(html, panel) {
  const start = html.indexOf(`data-menu-panel="${panel}"`);
  assert.notEqual(start, -1, `missing ${panel} panel`);
  const rest = html.slice(start);
  const nextPanel = rest.indexOf('data-menu-panel="', 1);
  const tabbar = rest.indexOf('class="menu-tabbar"');
  const end = [nextPanel, tabbar].filter((index) => index !== -1).sort((a, b) => a - b)[0];
  return rest.slice(0, end);
}

function actionsIn(html) {
  return [...html.matchAll(/data-action="([^"]+)"/g)].map((match) => match[1]);
}

test('main menu has four accessible tabs and panels without duplicate ids', async () => {
  const html = await read('index.html');
  const tabs = ['home', 'games', 'create', 'me'];

  assert.match(html, /class="menu-tabbar" role="tablist" data-i18n-aria-label="menu\.tabs\.label"/);
  for (const tab of tabs) {
    assert.match(
      html,
      new RegExp(`id="menu-tab-${tab}"[^>]*role="tab"[^>]*aria-selected="(?:true|false)"[^>]*aria-controls="menu-panel-${tab}"[^>]*data-menu-tab="${tab}"`),
    );
    assert.match(
      html,
      new RegExp(`id="menu-panel-${tab}" role="tabpanel" aria-labelledby="menu-tab-${tab}" data-menu-panel="${tab}"`),
    );
  }
  assert.match(html, /id="menu-tab-home"[^>]*aria-selected="true"/);
  for (const tab of tabs.slice(1)) {
    assert.match(html, new RegExp(`id="menu-panel-${tab}"[^>]*hidden`));
    assert.match(html, new RegExp(`id="menu-tab-${tab}"[^>]*tabindex="-1"`));
  }

  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'index.html must not contain duplicate ids');
});

test('menu panels preserve every feature action in its intended section', async () => {
  const html = await read('index.html');

  assert.deepEqual(actionsIn(panelHtml(html, 'home')), ['play', 'daily', 'knotwork', 'achievements']);
  assert.deepEqual(actionsIn(panelHtml(html, 'games')), ['levels', 'mirror', 'bridge', 'live', 'daily']);
  assert.deepEqual(actionsIn(panelHtml(html, 'create')), ['knotwork', 'workshop', 'shamsa', 'sandbox']);
  assert.deepEqual(actionsIn(panelHtml(html, 'me')), ['profile', 'achievements', 'gallery', 'settings']);
  assert.match(panelHtml(html, 'home'), /data-action="achievements" data-achievements-tab="missions"/);
});

test('new menu copy is localized and live menu state is wired from real progress', async () => {
  const [html, i18n, app, css] = await Promise.all([
    read('index.html'),
    read('src/i18n.js'),
    read('src/app.js'),
    read('styles/main.css'),
  ]);
  const keys = [
    'menu.tabs.label',
    'menu.tab.home',
    'menu.tab.games',
    'menu.tab.create',
    'menu.tab.me',
    'menu.play.cta',
    'menu.daily.ready',
    'menu.daily.startStreak',
    'menu.dailyArchive.sub',
    'menu.mission.today',
    'menu.mission.allDone',
    'menu.achievementsMissions',
    'menu.settings.sub',
  ];

  for (const key of keys) {
    const occurrences = i18n.split(`'${key}':`).length - 1;
    assert.equal(occurrences, 2, `${key} must exist in both fa and en strings`);
    assert.ok(
      html.includes(`"${key}"`) || app.includes(`'${key}'`),
      `${key} must be used by the menu markup or live menu rendering`,
    );
  }

  assert.match(app, /store\.dailyResult\(localDateKey\(\)\)/);
  assert.match(app, /store\.dailyStreak\(\)/);
  assert.match(app, /store\.knotworkUnlocks\(\)/);
  assert.match(app, /store\.missions\(\)\.daily/);
  assert.match(app, /menu-home-knotwork/);
  assert.match(app, /menu-games-daily-status/);
  assert.match(app, /menu-me-progress-fill/);
  assert.match(app, /event\.key === 'ArrowRight'/);
  assert.match(app, /event\.key === 'ArrowLeft'/);
  assert.match(app, /event\.key === 'Home'/);
  assert.match(app, /event\.key === 'End'/);
  assert.match(app, /document\.documentElement\.dir === 'rtl'/);
  assert.match(css, /\.app \{[\s\S]*env\(safe-area-inset-bottom/);
  assert.match(css, /\.menu-tabbar \{[\s\S]*flex-shrink: 0/);
  assert.match(css, /\.menu-panels \{[\s\S]*overflow-x: hidden/);
});

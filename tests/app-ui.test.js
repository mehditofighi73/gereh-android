import test from 'node:test';
import assert from 'node:assert/strict';
import { refreshSettingsLanguage } from '../src/ui/settings-language.js';

test('changing language from settings refreshes the open modal in the new language', () => {
  const events = [];
  const level = { id: 'level-7', name: { fa: 'گره هفتم', en: 'Seventh Knot' } };

  refreshSettingsLanguage({
    value: 'en',
    setLang: (value) => events.push(['language', value]),
    renderMenu: () => events.push(['menu']),
    renderLevels: (chapter) => events.push(['levels', chapter]),
    currentChapter: 3,
    level,
    updateGameName: (currentLevel) => events.push(['game-name', currentLevel.id]),
    reopenSettings: () => events.push(['settings-modal']),
  });

  assert.deepEqual(events, [
    ['language', 'en'],
    ['menu'],
    ['levels', 3],
    ['game-name', 'level-7'],
    ['settings-modal'],
  ]);
});

test('changing language from settings refreshes the modal even when no game is active', () => {
  const events = [];

  refreshSettingsLanguage({
    value: 'fa',
    setLang: (value) => events.push(['language', value]),
    renderMenu: () => events.push(['menu']),
    renderLevels: (chapter) => events.push(['levels', chapter]),
    currentChapter: 1,
    level: null,
    updateGameName: () => events.push(['unexpected-game-name']),
    reopenSettings: () => events.push(['settings-modal']),
  });

  assert.deepEqual(events, [
    ['language', 'fa'],
    ['menu'],
    ['levels', 1],
    ['settings-modal'],
  ]);
});

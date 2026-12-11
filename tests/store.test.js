import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

test('exports a versioned backup without exposing mutable internal state', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  store.recordLevel('level-1', { time: 42, moves: 18, stars: 3 });
  const backup = store.exportData();
  assert.equal(backup.schema, 1);
  assert.equal(backup.progress.levels['level-1'].stars, 3);
  backup.progress.levels['level-1'].stars = 0;
  assert.equal(store.levelResult('level-1').stars, 3);
});

test('imports a valid backup and persists it for the next launch', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  const backup = {
    schema: 1,
    settings: { lang: 'en', theme: 'light', sound: false },
    progress: { levels: { one: { done: true, bestTime: 30, bestMoves: 12, stars: 2 } }, daily: {} },
  };
  assert.equal(store.importData(backup), true);
  assert.equal(store.getSetting('lang'), 'en');
  assert.equal(store.levelResult('one').stars, 2);
  const restored = createStore(storage);
  assert.equal(restored.getSetting('theme'), 'light');
  assert.equal(restored.isLevelDone('one'), true);
});

test('rejects malformed or unsupported backups without changing progress', () => {
  const store = createStore(memoryStorage());
  store.recordLevel('safe', { time: 10, moves: 5, stars: 1 });
  assert.equal(store.importData({ schema: 99, progress: {} }), false);
  assert.equal(store.importData({ schema: 1, progress: { levels: 'not-an-object' } }), false);
  assert.equal(store.isLevelDone('safe'), true);
});

test('legacy schema-1 backups without cosmetics still import with safe defaults', () => {
  const store = createStore(memoryStorage());
  const backup = {
    schema: 1,
    settings: { lang: 'fa', theme: 'dark', sound: true, haptics: true },
    progress: { levels: {}, daily: {} },
  };
  assert.equal(store.importData(backup), true);
  assert.deepEqual(store.getCosmetics(), {
    theme: 'theme-lapis',
    ornament: null,
    avatar: 'default',
    badge: null,
  });
});

test('rewards can only be equipped after the required XP is earned', () => {
  const store = createStore(memoryStorage());
  assert.equal(store.equipReward('ornament-gold'), false);

  for (let i = 0; i < 4; i++) {
    store.recordLevel('gold-' + i, { time: 60, moves: 20, stars: 3 });
  }
  assert.equal(store.playerProfile().xp, 100);
  assert.equal(store.equipReward('ornament-gold'), true);
  assert.equal(store.getCosmetics().ornament, 'ornament-gold');
  assert.equal(store.clearCosmetic('ornament'), true);
  assert.equal(store.getCosmetics().ornament, null);
});

test('cosmetic equipment survives export, import and another launch', () => {
  const storage = memoryStorage();
  const original = createStore(storage);
  for (let i = 0; i < 6; i++) {
    original.recordLevel('avatar-' + i, { time: 50, moves: 18, stars: 3 });
  }
  assert.equal(original.playerProfile().xp, 150);
  assert.equal(original.equipReward('avatar-rosette'), true);
  assert.equal(original.equipReward('ornament-gold'), true);

  const backup = original.exportData();
  const restoredStorage = memoryStorage();
  const restored = createStore(restoredStorage);
  assert.equal(restored.importData(backup), true);
  assert.deepEqual(restored.getCosmetics(), backup.settings.cosmetics);
  const reopened = createStore(restoredStorage);
  assert.deepEqual(reopened.getCosmetics(), backup.settings.cosmetics);
  assert.deepEqual(backup.settings.cosmetics, {
    theme: 'theme-lapis',
    ornament: 'ornament-gold',
    avatar: 'avatar-rosette',
    badge: null,
  });

  const persistentStorage = memoryStorage();
  const persistent = createStore(persistentStorage);
  for (let i = 0; i < 6; i++) persistent.recordLevel('persist-' + i, { time: 50, moves: 18, stars: 3 });
  persistent.equipReward('avatar-rosette');
  const nextLaunch = createStore(persistentStorage);
  assert.equal(nextLaunch.getCosmetics().avatar, 'avatar-rosette');
});

test('importing a backup cannot equip a reward whose XP threshold is not met', () => {
  const store = createStore(memoryStorage());
  const backup = {
    schema: 1,
    settings: {
      cosmetics: {
        theme: 'theme-midnight',
        ornament: 'ornament-turquoise',
        avatar: 'avatar-master',
        badge: 'badge-dedicated',
      },
    },
    progress: { levels: {}, daily: {} },
  };
  assert.equal(store.importData(backup), true);
  assert.deepEqual(store.getCosmetics(), {
    theme: 'theme-lapis',
    ornament: null,
    avatar: 'default',
    badge: null,
  });
});

test('the Midnight palette stays locked until 250 XP is reached', () => {
  const store = createStore(memoryStorage());
  assert.equal(store.equipReward('theme-midnight'), false);
  for (let i = 0; i < 10; i++) {
    store.recordLevel('midnight-' + i, { time: 55, moves: 19, stars: 3 });
  }
  assert.equal(store.playerProfile().xp, 250);
  assert.equal(store.equipReward('theme-midnight'), true);
  assert.equal(store.getCosmetics().theme, 'theme-midnight');
});

test('bonus completion is gated at 500 campaign XP and grants 50 XP only once', () => {
  const store = createStore(memoryStorage());
  assert.equal(store.recordBonus({ time: 90, moves: 30, stars: 2 }).unlocked, false);
  assert.equal(store.bonusResult().done, false);

  for (let i = 0; i < 20; i++) {
    store.recordLevel('bonus-unlock-' + i, { time: 60, moves: 20, stars: 3 });
  }
  assert.equal(store.playerProfile().xp, 500);
  const first = store.recordBonus({ time: 90, moves: 30, stars: 2 });
  assert.equal(first.unlocked, true);
  assert.equal(first.firstCompletion, true);
  assert.equal(store.playerProfile().xp, 550);

  const replay = store.recordBonus({ time: 70, moves: 25, stars: 3 });
  assert.equal(replay.firstCompletion, false);
  assert.equal(replay.newBest, true);
  assert.equal(store.playerProfile().xp, 550);
  assert.equal(store.bonusResult().bestMoves, 25);
});

test('schema-1 backups preserve a completed bonus and reject an impossible locked completion', () => {
  const store = createStore(memoryStorage());
  const lockedClaim = {
    schema: 1,
    settings: { lang: 'fa', theme: 'dark' },
    progress: {
      levels: {},
      daily: {},
      bonus: { done: true, bestTime: 50, bestMoves: 20, stars: 3 },
    },
  };
  assert.equal(store.importData(lockedClaim), false);

  const eligibleLevels = {};
  for (let i = 0; i < 20; i++) {
    eligibleLevels['level-' + i] = { done: true, bestTime: 60, bestMoves: 20, stars: 3 };
  }
  const valid = {
    schema: 1,
    settings: { lang: 'fa', theme: 'dark' },
    progress: {
      levels: eligibleLevels,
      daily: {},
      bonus: { done: true, bestTime: 50, bestMoves: 20, stars: 3 },
    },
  };
  assert.equal(store.importData(valid), true);
  assert.equal(store.playerProfile().xp, 550);
  assert.equal(store.bonusResult().bestTime, 50);
});

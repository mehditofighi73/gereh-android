import test from 'node:test';
import assert from 'node:assert/strict';
import { getPlayerLevel, getPlayerProfile, REWARDS } from '../src/core/progression.js';
import { createStore } from '../src/store.js';

test('player levels advance in fixed 100 XP bands and rank thresholds are stable', () => {
  assert.deepEqual(
    (({ level, currentLevelXp, nextLevelXp, rank }) => ({ level, currentLevelXp, nextLevelXp, rank }))(getPlayerLevel(0)),
    { level: 1, currentLevelXp: 0, nextLevelXp: 100, rank: 'novice' },
  );
  assert.equal(getPlayerLevel(299).level, 3);
  assert.equal(getPlayerLevel(299).currentLevelXp, 99);
  assert.equal(getPlayerLevel(200).rank, 'seeker');
  assert.equal(getPlayerLevel(1000).rank, 'master');
});

test('profile XP is derived from existing campaign and daily progress', () => {
  const profile = getPlayerProfile({
    levels: {
      one: { done: true, stars: 3 },
      two: { done: true, stars: 2 },
      unfinished: { done: false, stars: 3 },
    },
    daily: { '2026-12-10': { done: true } },
  });
  assert.equal(profile.xp, 65);
  assert.equal(profile.completedLevels, 2);
  assert.equal(profile.stars, 5);
  assert.equal(profile.level, 1);
});

test('reward catalog includes every selected reward category and unlocks by XP', () => {
  const types = new Set(REWARDS.map((reward) => reward.type));
  for (const type of ['theme', 'ornament', 'avatar', 'bonus', 'badge']) assert.equal(types.has(type), true);
  const profile = getPlayerProfile({ levels: {}, daily: {} });
  assert.equal(profile.rewards.find((reward) => reward.id === 'theme-lapis').unlocked, true);
  assert.equal(profile.rewards.find((reward) => reward.id === 'bonus-knot').unlocked, false);
});

test('store exposes a profile without changing schema-1 backup compatibility', () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
  const store = createStore(storage);
  store.recordLevel('one', { time: 20, moves: 8, stars: 3 });
  assert.equal(store.playerProfile().xp, 25);
  const backup = store.exportData();
  assert.equal(backup.schema, 1);
  const restored = createStore(storage);
  assert.equal(restored.playerProfile().xp, 25);
});

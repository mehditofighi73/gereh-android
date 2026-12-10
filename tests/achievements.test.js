import test from 'node:test';
import assert from 'node:assert/strict';
import { getAchievementSummary, getDailyStreak, getExperience } from '../src/core/achievements.js';

const DAY = 24 * 60 * 60 * 1000;
const date = (offset = 0) => new Date(Date.UTC(2026, 11, 10 + offset));

 test('awards milestones from completed levels and daily challenges', () => {
  const summary = getAchievementSummary({
    levels: {
      a: { done: true, stars: 3 },
      b: { done: true, stars: 2 },
      c: { done: true, stars: 1 },
    },
    daily: { '2026-12-10': { done: true } },
  }, date());

  assert.equal(summary.completedLevels, 3);
  assert.equal(summary.totalStars, 6);
  assert.ok(summary.unlocked.includes('first-knot'));
  assert.ok(summary.unlocked.includes('perfect-knot'));
  assert.ok(summary.unlocked.includes('daily-spark'));
  assert.equal(summary.unlocked.includes('master'), false);
});

test('daily streak is zero after a missed day and continues through today or yesterday', () => {
  assert.equal(getDailyStreak({
    '2026-12-06': { done: true },
    '2026-12-07': { done: true },
  }, date()), 0);
  assert.equal(getDailyStreak({
    '2026-12-08': { done: true },
    '2026-12-09': { done: true },
  }, date()), 2);
  assert.equal(getDailyStreak({
    '2026-12-09': { done: true },
    '2026-12-10': { done: true },
  }, date()), 2);
});

test('experience is deterministic and rewards stars and daily clears', () => {
  const xp = getExperience({
    levels: { a: { done: true, stars: 3 }, b: { done: true, stars: 1 } },
    daily: { '2026-12-10': { done: true }, '2026-12-09': { done: false } },
  });
  assert.equal(xp, 60);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXTENDED_ACHIEVEMENTS,
  getExtendedAchievements,
  getActiveMissions,
  buildProgressionMap,
} from '../src/core/missions.js';
import { localDateKey } from '../src/core/daily-calendar.js';

test('extended achievements unlock accurately without touching legacy XP logic', () => {
  assert.ok(EXTENDED_ACHIEVEMENTS.length >= 9);
  const unlocked = getExtendedAchievements({
    mirror: { 'm-1': { done: true }, 'm-2': { done: true }, 'm-3': { done: true } },
    live: { solved: 3, uniqueSolved: 2 },
    workshop: { items: [{ id: 'ws-1' }] },
    stats: { fastSolves: 1, hardSolves: 3, dailyDates: {} },
  });
  const byId = Object.fromEntries(unlocked.map((a) => [a.id, a.unlocked]));
  assert.equal(byId['mirror-artisan'], true);
  assert.equal(byId['live-architect'], true);
  assert.equal(byId['workshop-creator'], true);
  assert.equal(byId['speed-weaver'], true);
  assert.equal(byId['hard-conqueror'], true);
  assert.equal(byId['mirror-master'], false);
});

test('getActiveMissions rolls up daily and weekly progress deterministically', () => {
  const now = new Date(2026, 11, 24, 12, 0);
  const today = localDateKey(now);
  const missions = getActiveMissions({
    daily: { [today]: { done: true }, '2026-12-23': { done: true }, '2026-12-22': { done: true } },
    stats: {
      dailyDates: {
        [today]: { solves: 2, perfect: 1, mirror: 0, live: 1 },
        '2026-12-23': { solves: 3, perfect: 0, mirror: 1, live: 0 },
      },
    },
  }, now);
  assert.equal(missions.daily.length, 3);
  assert.equal(missions.weekly.length, 3);
  assert.equal(missions.completedCount, 6);
});

test('buildProgressionMap summarizes chapters and star totals accurately', () => {
  const chapters = [{ id: 1, name: { fa: 'اول', en: 'One' } }, { id: 2, name: { fa: 'دوم', en: 'Two' } }];
  const levels = [
    { id: 'c1-01', chapter: 1 },
    { id: 'c1-02', chapter: 1 },
    { id: 'c2-01', chapter: 2 },
  ];
  const map = buildProgressionMap({
    levels: {
      'c1-01': { done: true, stars: 3 },
      'c1-02': { done: true, stars: 2 },
    },
  }, chapters, levels);
  assert.equal(map[0].complete, true);
  assert.equal(map[0].stars, 5);
  assert.equal(map[0].percent, 100);
  assert.equal(map[1].complete, false);
  assert.equal(map[1].percent, 0);
});

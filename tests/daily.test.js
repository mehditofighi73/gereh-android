import test from 'node:test';
import assert from 'node:assert/strict';
import { createDailyLevel, getDailyKey, getDailyKeyOffset, isValidDailyKey } from '../src/core/daily.js';
import { normalizeLevel, validateLevel } from '../src/core/level.js';

test('daily keys use local calendar dates and zero-padded fields', () => {
  assert.equal(getDailyKey(new Date(2026, 0, 5, 23, 45)), '2026-01-05');
});

test('daily archive offsets cross month, year, and leap-day boundaries safely', () => {
  assert.equal(getDailyKeyOffset(-1, new Date(2026, 0, 1, 0, 5)), '2025-12-31');
  assert.equal(getDailyKeyOffset(1, new Date(2024, 1, 28, 23, 55)), '2024-02-29');
  assert.equal(getDailyKeyOffset(1, new Date(2024, 1, 29, 12)), '2024-03-01');
});

test('daily keys reject impossible calendar dates and invalid offsets', () => {
  assert.equal(isValidDailyKey('2026-02-29'), false);
  assert.equal(isValidDailyKey('2024-02-29'), true);
  assert.equal(isValidDailyKey('2026-13-01'), false);
  assert.throws(() => getDailyKeyOffset(1.5), RangeError);
});

test('a daily challenge is reproducible and structurally valid for its date', () => {
  const first = createDailyLevel('2026-12-10', 1500);
  const second = createDailyLevel('2026-12-10', 1500);
  assert.ok(first);
  assert.ok(second);
  assert.equal(first.id, 'daily-2026-12-10');
  assert.deepEqual(first.walls, second.walls);
  assert.deepEqual(first.dots, second.dots);
  assert.deepEqual(first.solution, second.solution);
  assert.deepEqual(validateLevel(normalizeLevel(first)), []);
});

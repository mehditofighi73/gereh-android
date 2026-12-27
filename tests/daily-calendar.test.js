import test from 'node:test';
import assert from 'node:assert/strict';
import {
  localDateKey,
  parseDateKey,
  addDaysToKey,
  localWeekKey,
  daysInLocalMonth,
  buildMonthCalendar,
  recentArchiveKeys,
  formatCalendarMonthLabel,
} from '../src/core/daily-calendar.js';

test('localDateKey, parseDateKey and leap years stay strictly local and valid', () => {
  const key = localDateKey(new Date(2026, 11, 24, 23, 55, 0));
  assert.equal(key, '2026-12-24');
  assert.deepEqual(parseDateKey('2026-12-24'), { year: 2026, month: 12, day: 24 });
  assert.equal(parseDateKey('2026-02-30'), null);
  assert.equal(daysInLocalMonth(2024, 2), 29);
  assert.equal(daysInLocalMonth(2026, 2), 28);
});

test('addDaysToKey handles month and year boundaries cleanly', () => {
  assert.equal(addDaysToKey('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysToKey('2026-03-01', -1), '2026-02-28');
  assert.equal(addDaysToKey('2024-03-01', -1), '2024-02-29');
});

test('localWeekKey returns consistent ISO week format for dates in the same week', () => {
  const mon = localWeekKey(new Date(2026, 11, 21, 12, 0));
  const sun = localWeekKey(new Date(2026, 11, 27, 12, 0));
  assert.equal(mon, sun);
  assert.match(mon, /^\d{4}-W\d{2}$/);
});

test('buildMonthCalendar computes Saturday-first offset, solved states, and playable 60-day archive', () => {
  const now = new Date(2026, 11, 24, 10, 0);
  const progress = {
    '2026-12-24': { done: true, time: 18500, moves: 16 },
    '2026-12-20': { done: true, time: 24000, moves: 21 },
  };
  const cal = buildMonthCalendar(2026, 12, progress, now, 60);
  assert.equal(cal.totalDays, 31);
  assert.equal(cal.solvedCount, 2);
  assert.equal(cal.days[23].isToday, true);
  assert.equal(cal.days[23].solved, true);
  assert.equal(cal.days[24].isFuture, true);
  assert.equal(cal.days[24].playable, false);
  assert.equal(cal.days[19].isArchived, true);
  assert.equal(cal.days[19].playable, true);
  assert.ok(cal.leadingBlanks >= 0 && cal.leadingBlanks <= 6);
  const recent = recentArchiveKeys(now, 7);
  assert.equal(recent.length, 7);
  assert.equal(recent[0], '2026-12-24');
});

test('formatCalendarMonthLabel shows Jalali month/year in Persian, Gregorian in English', () => {
  // Mid-December 2026 falls in Azar 1405.
  const fa = formatCalendarMonthLabel(2026, 12, 'fa');
  assert.match(fa, /آذر/);
  assert.match(fa, /۱۴۰۵/);
  assert.equal(formatCalendarMonthLabel(2026, 12, 'en'), 'December 2026');
  assert.equal(formatCalendarMonthLabel(2026, 1, 'en'), 'January 2026');
});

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
  gregorianToJalali,
  jalaliToGregorian,
  isLeapJalaliYear,
  daysInJalaliMonth,
  buildJalaliMonthCalendar,
  calendarMonthOfKey,
  firstKeyOfCalendarMonth,
  shiftMonth,
  formatDateKeyForLang,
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

test('formatCalendarMonthLabel takes the language calendar year/month', () => {
  assert.match(formatCalendarMonthLabel(1405, 10, 'fa'), /دی/);
  assert.match(formatCalendarMonthLabel(1405, 10, 'fa'), /۱۴۰۵/);
  assert.equal(formatCalendarMonthLabel(2026, 12, 'en'), 'December 2026');
  assert.equal(formatCalendarMonthLabel(2026, 1, 'en'), 'January 2026');
});

test('Jalali conversion matches Intl and round-trips across decades', () => {
  assert.deepEqual(gregorianToJalali(2026, 12, 27), { year: 1405, month: 10, day: 6 });
  assert.deepEqual(jalaliToGregorian(1405, 10, 6), { year: 2026, month: 12, day: 27 });
  // Nowruz boundaries.
  assert.deepEqual(gregorianToJalali(2026, 3, 21), { year: 1405, month: 1, day: 1 });
  assert.deepEqual(gregorianToJalali(2026, 3, 20), { year: 1404, month: 12, day: 29 });
  const fmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', {
    year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC',
  });
  for (let t = Date.UTC(1990, 0, 1); t < Date.UTC(2060, 0, 1); t += 86400000 * 13) {
    const d = new Date(t);
    const j = gregorianToJalali(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    const parts = fmt.formatToParts(d);
    const get = (k) => Number(parts.find((x) => x.type === k).value);
    assert.deepEqual(j, { year: get('year'), month: get('month'), day: get('day') });
    assert.deepEqual(jalaliToGregorian(j.year, j.month, j.day), {
      year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(),
    });
  }
});

test('Jalali month lengths incl. leap Esfand', () => {
  assert.equal(daysInJalaliMonth(1405, 1), 31);
  assert.equal(daysInJalaliMonth(1405, 6), 31);
  assert.equal(daysInJalaliMonth(1405, 7), 30);
  assert.equal(daysInJalaliMonth(1405, 11), 30);
  assert.equal(isLeapJalaliYear(1403), true);
  assert.equal(daysInJalaliMonth(1403, 12), 30);
  assert.equal(isLeapJalaliYear(1404), false);
  assert.equal(daysInJalaliMonth(1404, 12), 29);
});

test('buildJalaliMonthCalendar: Dey 1405 grid maps cells to Gregorian keys', () => {
  const now = new Date(2026, 11, 27, 12, 0);
  const cal = buildJalaliMonthCalendar(1405, 10, { '2026-12-27': { done: true } }, now, 60);
  assert.equal(cal.totalDays, 30);
  const today = cal.days.find((d) => d.isToday);
  assert.equal(today.day, 6);
  assert.equal(today.key, '2026-12-27');
  assert.equal(today.solved, true);
  assert.equal(cal.days[0].key, '2026-12-22'); // 1 Dey 1405
  assert.equal(cal.days[29].key, '2027-01-20'); // 30 Dey 1405
  // 1 Dey 1405 is a Tuesday; Saturday-first offset = 3.
  assert.equal(cal.leadingBlanks, 3);
  assert.equal(cal.days[6].isFuture, true);
  assert.equal(cal.days[6].playable, false);
  assert.equal(cal.solvedCount, 1);
});

test('calendar month helpers switch systems and cross year boundaries', () => {
  assert.deepEqual(calendarMonthOfKey('2026-12-27', 'fa'), { year: 1405, month: 10 });
  assert.deepEqual(calendarMonthOfKey('2026-12-27', 'en'), { year: 2026, month: 12 });
  assert.equal(firstKeyOfCalendarMonth(1405, 10, 'fa'), '2026-12-22');
  assert.equal(firstKeyOfCalendarMonth(2026, 12, 'en'), '2026-12-01');
  assert.deepEqual(shiftMonth(1405, 12, 1), { year: 1406, month: 1 });
  assert.deepEqual(shiftMonth(1405, 1, -1), { year: 1404, month: 12 });
  assert.match(formatDateKeyForLang('2026-12-27', 'fa'), /۶ دی ۱۴۰۵/);
  assert.equal(formatDateKeyForLang('2026-12-27', 'en'), '27 Dec 2026');
});

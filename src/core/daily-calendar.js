// Timezone-safe offline Daily Calendar & Archive helpers ("روزنگار آفلاین").
// Uses explicit local Y-M-D integer keys to avoid UTC midnight shift and DST bugs.

export function localDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(key) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (probe.getFullYear() !== year || probe.getMonth() !== month - 1 || probe.getDate() !== day) {
    return null;
  }
  return { year, month, day };
}

/** Add/subtract whole local calendar days safely (noon anchor prevents DST drift). */
export function addDaysToKey(key, delta) {
  const parsed = parseDateKey(key);
  if (!parsed) return null;
  const date = new Date(parsed.year, parsed.month - 1, parsed.day + delta, 12, 0, 0, 0);
  return localDateKey(date);
}

/** Return Monday-anchored ISO week key (YYYY-Www) using local calendar date. */
export function localWeekKey(date = new Date()) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0);
  const dayNum = (d.getDay() + 6) % 7; // Mon=0..Sun=6
  d.setDate(d.getDate() - dayNum + 3); // Thursday anchors ISO week
  const firstThursday = new Date(d.getFullYear(), 0, 4, 12, 0, 0, 0);
  const firstDayNum = (firstThursday.getDay() + 6) % 7;
  firstThursday.setDate(firstThursday.getDate() - firstDayNum + 3);
  const week = 1 + Math.round((d - firstThursday) / 604800000);
  return `${d.getFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function daysInLocalMonth(year, month1Based) {
  return new Date(year, month1Based, 0, 12, 0, 0, 0).getDate();
}

/**
 * Build a complete monthly calendar model for UI rendering.
 * `todayKey` uses local timezone; archive allows playing the past `archiveDays` days.
 */
export function buildMonthCalendar(year, month1Based, dailyProgress = {}, now = new Date(), archiveDays = 60) {
  const todayKey = localDateKey(now);
  const earliestArchive = addDaysToKey(todayKey, -archiveDays);
  const totalDays = daysInLocalMonth(year, month1Based);
  // Saturday-first offset (Persian week: Sat=0..Fri=6)
  const firstJsDay = new Date(year, month1Based - 1, 1, 12, 0, 0, 0).getDay();
  const leadingBlanks = (firstJsDay + 1) % 7;

  const days = [];
  let solvedCount = 0;

  for (let day = 1; day <= totalDays; day++) {
    const key = `${year}-${String(month1Based).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const entry = dailyProgress[key] || null;
    const solved = Boolean(entry?.done);
    if (solved) solvedCount++;
    const isToday = key === todayKey;
    const isFuture = key > todayKey;
    const isArchived = !isFuture && key >= earliestArchive;
    days.push({
      day,
      key,
      solved,
      time: entry?.time ?? null,
      moves: entry?.moves ?? null,
      isToday,
      isFuture,
      isArchived,
      playable: isToday || isArchived,
    });
  }

  return {
    year,
    month: month1Based,
    leadingBlanks,
    totalDays,
    solvedCount,
    todayKey,
    days,
  };
}

export function recentArchiveKeys(now = new Date(), count = 14) {
  const today = localDateKey(now);
  const keys = [];
  for (let i = 0; i < count; i++) {
    keys.push(addDaysToKey(today, -i));
  }
  return keys;
}

/* ── Jalali (Persian) calendar conversion ─────────────────────────────
 * Arithmetic algorithm (33-year sub-cycles with the standard break
 * years, as used by the well-known jalaali conversion). Exact for the
 * range the game can display; tests verify it against
 * Intl.DateTimeFormat('fa-IR-u-ca-persian') across many dates.
 */
const JALALI_BREAKS = [
  -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210,
  1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178,
];
const div = (a, b) => Math.trunc(a / b);
const mod = (a, b) => a - div(a, b) * b;

function jalCal(jy) {
  const bl = JALALI_BREAKS.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = JALALI_BREAKS[0];
  let jump = 0;
  for (let i = 1; i < bl; i++) {
    const jm = JALALI_BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ += div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }
  let n = jy - jp;
  leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  return { leap, gy, march };
}

function gregorianToJdn(gy, gm, gd) {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4)
    + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}
function jdnToGregorian(jdn) {
  let j = 4 * jdn + 139361631;
  j += div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { year: gy, month: gm, day: gd };
}
function jalaliToJdn(jy, jm, jd) {
  const r = jalCal(jy);
  return gregorianToJdn(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}
function jdnToJalali(jdn) {
  const gy = jdnToGregorian(jdn).year;
  let jy = gy - 621;
  const r = jalCal(jy);
  const jdn1f = gregorianToJdn(gy, 3, r.march);
  let k = jdn - jdn1f;
  if (k >= 0) {
    if (k <= 185) return { year: jy, month: 1 + div(k, 31), day: mod(k, 31) + 1 };
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  return { year: jy, month: 7 + div(k, 30), day: mod(k, 30) + 1 };
}

export function gregorianToJalali(gy, gm, gd) {
  return jdnToJalali(gregorianToJdn(gy, gm, gd));
}
export function jalaliToGregorian(jy, jm, jd) {
  return jdnToGregorian(jalaliToJdn(jy, jm, jd));
}
export function isLeapJalaliYear(jy) {
  return jalCal(jy).leap === 0;
}
export function daysInJalaliMonth(jy, jm) {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isLeapJalaliYear(jy) ? 30 : 29;
}
export function jalaliOfKey(key) {
  const p = parseDateKey(key);
  return p ? gregorianToJalali(p.year, p.month, p.day) : null;
}
export function keyOfJalali(jy, jm, jd) {
  const g = jalaliToGregorian(jy, jm, jd);
  return `${g.year}-${String(g.month).padStart(2, '0')}-${String(g.day).padStart(2, '0')}`;
}

/**
 * Build a true Jalali month grid: day numbers are Jalali, Saturday-first
 * offset, and every cell maps to its Gregorian local date key (progress
 * and archive rules stay keyed exactly as before).
 */
export function buildJalaliMonthCalendar(jy, jm, dailyProgress = {}, now = new Date(), archiveDays = 60) {
  const todayKey = localDateKey(now);
  const earliestArchive = addDaysToKey(todayKey, -archiveDays);
  const totalDays = daysInJalaliMonth(jy, jm);
  const first = jalaliToGregorian(jy, jm, 1);
  const firstJsDay = new Date(first.year, first.month - 1, first.day, 12, 0, 0, 0).getDay();
  const leadingBlanks = (firstJsDay + 1) % 7; // Sat=0..Fri=6
  const days = [];
  let solvedCount = 0;
  for (let day = 1; day <= totalDays; day++) {
    const key = keyOfJalali(jy, jm, day);
    const entry = dailyProgress[key] || null;
    const solved = Boolean(entry?.done);
    if (solved) solvedCount++;
    const isToday = key === todayKey;
    const isFuture = key > todayKey;
    const isArchived = !isFuture && key >= earliestArchive;
    days.push({
      day, key, solved,
      time: entry?.time ?? null,
      moves: entry?.moves ?? null,
      isToday, isFuture, isArchived,
      playable: isToday || isArchived,
    });
  }
  return { year: jy, month: jm, leadingBlanks, totalDays, solvedCount, todayKey, days, system: 'jalali' };
}

/** Month (in the language's calendar system) containing a Gregorian key. */
export function calendarMonthOfKey(key, lang = 'fa') {
  const p = parseDateKey(key);
  if (!p) return null;
  if (lang === 'fa') {
    const j = gregorianToJalali(p.year, p.month, p.day);
    return { year: j.year, month: j.month };
  }
  return { year: p.year, month: p.month };
}

/** Gregorian key of the first day of a month in the language's system. */
export function firstKeyOfCalendarMonth(year, month, lang = 'fa') {
  if (lang === 'fa') return keyOfJalali(year, month, 1);
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

export function shiftMonth(year, month, delta) {
  const total = year * 12 + (month - 1) + delta;
  return { year: Math.floor(total / 12), month: mod(total, 12) + 1 };
}

/**
 * Human month label. `year`/`month` are in the language's own calendar:
 * Jalali for fa, Gregorian for en.
 */
export function formatCalendarMonthLabel(year, month1Based, lang = 'fa') {
  if (lang === 'fa') {
    const g = jalaliToGregorian(year, month1Based, 15);
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      month: 'long', year: 'numeric',
    }).format(new Date(g.year, g.month - 1, g.day, 12, 0, 0, 0));
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'long', year: 'numeric',
  }).format(new Date(year, month1Based - 1, 15, 12, 0, 0, 0));
}

/** Human date for a Gregorian key: Jalali in fa (۶ دی ۱۴۰۵), Gregorian in en. */
export function formatDateKeyForLang(key, lang = 'fa') {
  const p = parseDateKey(key);
  if (!p) return String(key || '');
  const date = new Date(p.year, p.month - 1, p.day, 12, 0, 0, 0);
  if (lang === 'fa') {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      day: 'numeric', month: 'long', year: 'numeric',
    }).format(date);
  }
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
  }).format(date);
}

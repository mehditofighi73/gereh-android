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

/**
 * Human month label for the daily calendar. Persian shows the Jalali
 * month/year for the (Gregorian-keyed) month being browsed; English shows
 * the Gregorian month name and year. A mid-month anchor keeps the label
 * inside the intended month regardless of timezone.
 */
export function formatCalendarMonthLabel(year, month1Based, lang = 'fa') {
  const anchor = new Date(year, month1Based - 1, 15, 12, 0, 0, 0);
  if (lang === 'fa') {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      month: 'long', year: 'numeric',
    }).format(anchor);
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'long', year: 'numeric',
  }).format(anchor);
}

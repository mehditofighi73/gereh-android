import { generateLevel } from './generator.js';
import { hashString } from './rng.js';

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export function getDailyKey(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Calendar-safe local-date offset; noon avoids DST midnight edge cases. */
export function getDailyKeyOffset(offset, baseDate = new Date()) {
  if (!Number.isInteger(offset) || Math.abs(offset) > 3660) throw new RangeError('Daily offset is out of range.');
  const date = new Date(baseDate);
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  return getDailyKey(date);
}

export function isValidDailyKey(key) {
  if (typeof key !== 'string' || !DATE_KEY.test(key)) return false;
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month && date.getUTCDate() === day;
}

/** Same date always produces the same fully local daily challenge. */
export function createDailyLevel(key, budgetMs = 800) {
  if (!isValidDailyKey(key)) return null;
  const generated = generateLevel({
    w: 6,
    h: 6,
    colors: 5,
    wallPattern: 'corners',
    seed: hashString(key),
    budgetMs,
  });
  if (!generated) return null;
  return {
    id: 'daily-' + key,
    chapter: 0,
    name: { fa: 'روزنگارِ ' + key, en: 'Daily ' + key },
    colors: 5,
    difficulty: 3,
    ...generated,
  };
}

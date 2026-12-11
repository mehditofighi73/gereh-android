import { getAchievementSummary, getDailyStreak, getExperience } from './core/achievements.js';
import { getPlayerProfile, REWARDS, BONUS_UNLOCK_XP } from './core/progression.js';

const KEY = 'gereh.v1';
const LEGACY_KEY = 'girih.v1';
const DEFAULTS = {
  settings: { lang: 'fa', theme: 'dark', sound: true, haptics: true, cosmetics: { theme: 'theme-lapis', ornament: null, avatar: 'default', badge: null } },
  progress: { levels: {}, daily: {}, bonus: { done: false, bestTime: null, bestMoves: null, stars: 0 } },
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const COSMETIC_TYPES = Object.freeze({
  theme: 'theme',
  ornament: 'ornament',
  avatar: 'avatar',
  badge: 'badge',
});

function normalizeCosmetics(value, progress) {
  const normalized = { ...DEFAULTS.settings.cosmetics };
  if (!isRecord(value)) return normalized;

  const xp = getPlayerProfile(progress).xp;
  for (const [slot, type] of Object.entries(COSMETIC_TYPES)) {
    const id = value[slot];
    if (id === undefined) continue;
    if ((slot === 'ornament' || slot === 'badge') && id === null) {
      normalized[slot] = null;
      continue;
    }
    if (slot === 'avatar' && id === 'default') {
      normalized.avatar = 'default';
      continue;
    }
    const reward = REWARDS.find((item) => item.id === id && item.type === type);
    if (reward && reward.xp <= xp) normalized[slot] = id;
  }
  return normalized;
}

function normalizeBonusProgress(value, strict = false) {
  const empty = { done: false, bestTime: null, bestMoves: null, stars: 0 };
  if (value === undefined || value === null) return { ...empty };
  if (!isRecord(value)) return strict ? null : { ...empty };
  if (typeof value.done !== 'boolean') return strict ? null : { ...empty };
  if (value.bestTime != null && (!Number.isFinite(value.bestTime) || value.bestTime < 0)) return strict ? null : { ...empty };
  if (value.bestMoves != null && (!Number.isInteger(value.bestMoves) || value.bestMoves < 0)) return strict ? null : { ...empty };
  if (value.stars !== undefined && (!Number.isInteger(value.stars) || value.stars < 0 || value.stars > 3)) return strict ? null : { ...empty };
  return {
    done: value.done,
    bestTime: value.bestTime ?? null,
    bestMoves: value.bestMoves ?? null,
    stars: value.stars ?? 0,
  };
}

function normalizeBackup(backup) {
  if (!isRecord(backup) || backup.schema !== 1 || !isRecord(backup.settings) || !isRecord(backup.progress)) return null;
  if (!isRecord(backup.progress.levels) || !isRecord(backup.progress.daily)) return null;
  const settings = backup.settings;
  if (settings.cosmetics !== undefined && !isRecord(settings.cosmetics)) return null;
  if (settings.lang !== undefined && !['fa', 'en'].includes(settings.lang)) return null;
  if (settings.theme !== undefined && !['dark', 'light'].includes(settings.theme)) return null;
  if (settings.sound !== undefined && typeof settings.sound !== 'boolean') return null;
  if (settings.haptics !== undefined && typeof settings.haptics !== 'boolean') return null;

  const levels = {};
  for (const [id, entry] of Object.entries(backup.progress.levels)) {
    if (!id || !isRecord(entry) || typeof entry.done !== 'boolean') return null;
    if (entry.bestTime != null && (!Number.isFinite(entry.bestTime) || entry.bestTime < 0)) return null;
    if (entry.bestMoves != null && (!Number.isInteger(entry.bestMoves) || entry.bestMoves < 0)) return null;
    if (entry.stars !== undefined && (!Number.isInteger(entry.stars) || entry.stars < 0 || entry.stars > 3)) return null;
    levels[id] = {
      done: entry.done,
      bestTime: entry.bestTime ?? null,
      bestMoves: entry.bestMoves ?? null,
      stars: entry.stars ?? 0,
    };
  }

  const daily = {};
  for (const [date, entry] of Object.entries(backup.progress.daily)) {
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date) || !isRecord(entry) || typeof entry.done !== 'boolean') return null;
    if (entry.time != null && (!Number.isFinite(entry.time) || entry.time < 0)) return null;
    daily[date] = { ...entry };
  }

  const bonus = normalizeBonusProgress(backup.progress.bonus, true);
  if (!bonus) return null;
  if (bonus.done && getExperience({ levels, daily }) < BONUS_UNLOCK_XP) return null;
  const progress = { levels, daily, bonus };
  return {
    settings: { ...DEFAULTS.settings, ...settings, cosmetics: normalizeCosmetics(settings.cosmetics, progress) },
    progress,
  };
}

export function createStore(storage = globalThis.localStorage) {
  let data = clone(DEFAULTS);
  let migrated = false;
  try {
    const raw = storage?.getItem(KEY) || storage?.getItem(LEGACY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const progress = {
        levels: (parsed.progress && parsed.progress.levels) || {},
        daily: (parsed.progress && parsed.progress.daily) || {},
        bonus: normalizeBonusProgress(parsed.progress && parsed.progress.bonus),
      };
      if (progress.bonus.done && getExperience({ levels: progress.levels, daily: progress.daily }) < BONUS_UNLOCK_XP) {
        progress.bonus = normalizeBonusProgress(undefined);
      }
      const settings = isRecord(parsed.settings) ? parsed.settings : {};
      data = {
        settings: { ...DEFAULTS.settings, ...settings, cosmetics: normalizeCosmetics(settings.cosmetics, progress) },
        progress,
      };
      migrated = !storage?.getItem(KEY);
    }
  } catch {
    data = clone(DEFAULTS);
  }

  function save() {
    try {
      storage?.setItem(KEY, JSON.stringify(data));
    } catch {
      // Storage can be unavailable in private browsing; gameplay remains available.
    }
  }

  if (migrated) save();

  function setCosmetic(slot, id) {
    if (!Object.prototype.hasOwnProperty.call(COSMETIC_TYPES, slot)) return false;
    if (id === null && (slot === 'ornament' || slot === 'badge')) {
      data.settings.cosmetics[slot] = null;
      save();
      return true;
    }
    if (slot === 'avatar' && id === 'default') {
      data.settings.cosmetics.avatar = 'default';
      save();
      return true;
    }
    const reward = REWARDS.find((item) => item.id === id && item.type === COSMETIC_TYPES[slot]);
    if (!reward || reward.xp > getPlayerProfile(data.progress).xp) return false;
    data.settings.cosmetics[slot] = id;
    save();
    return true;
  }

  return {
    getSetting(key, fallback) { return data.settings[key] ?? fallback; },
    setSetting(key, value) { data.settings[key] = value; save(); },
    getCosmetics() { return { ...data.settings.cosmetics }; },
    setCosmetic(slot, id) { return setCosmetic(slot, id); },
    equipReward(id) {
      const reward = REWARDS.find((item) => item.id === id);
      return reward ? setCosmetic(reward.type, reward.id) : false;
    },
    clearCosmetic(slot) { return setCosmetic(slot, null); },
    levelResult(id) { return data.progress.levels[id] || null; },
    isLevelDone(id) { return Boolean(data.progress.levels[id]?.done); },
    recordLevel(id, result) {
      const prev = data.progress.levels[id] || { done: false, bestTime: null, bestMoves: null, stars: 0 };
      const next = {
        done: true,
        bestTime: prev.bestTime == null ? result.time : Math.min(prev.bestTime, result.time),
        bestMoves: prev.bestMoves == null ? result.moves : Math.min(prev.bestMoves, result.moves),
        stars: Math.max(prev.stars || 0, result.stars),
      };
      data.progress.levels[id] = next;
      save();
      return { record: next, newBest: prev.bestTime == null || result.time < prev.bestTime };
    },
    bonusResult() { return { ...data.progress.bonus }; },
    isBonusDone() { return Boolean(data.progress.bonus.done); },
    recordBonus(result) {
      const prev = data.progress.bonus;
      if (!prev.done && getExperience(data.progress) < BONUS_UNLOCK_XP) {
        return { record: { ...prev }, newBest: false, unlocked: false, firstCompletion: false };
      }
      const next = {
        done: true,
        bestTime: prev.bestTime == null ? result.time : Math.min(prev.bestTime, result.time),
        bestMoves: prev.bestMoves == null ? result.moves : Math.min(prev.bestMoves, result.moves),
        stars: Math.max(prev.stars || 0, result.stars),
      };
      data.progress.bonus = next;
      save();
      return {
        record: { ...next },
        newBest: prev.bestTime == null || result.time < prev.bestTime,
        unlocked: true,
        firstCompletion: !prev.done,
      };
    },
    dailyResult(dateKey) { return data.progress.daily[dateKey] || null; },
    recordDaily(dateKey, result) {
      const prev = data.progress.daily[dateKey];
      data.progress.daily[dateKey] = prev?.done
        ? { ...result, time: Math.min(prev.time ?? result.time, result.time), done: true }
        : result;
      save();
    },
    dailyStreak(now = new Date()) { return getDailyStreak(data.progress.daily, now); },
    achievementSummary(now = new Date()) { return getAchievementSummary(data.progress, now); },
    playerProfile() { return getPlayerProfile(data.progress); },
    exportData() {
      return { schema: 1, exportedAt: new Date().toISOString(), ...clone(data) };
    },
    importData(backup) {
      const normalized = normalizeBackup(backup);
      if (!normalized) return false;
      data = normalized;
      save();
      return true;
    },
    totals(totalLevels) {
      const entries = Object.values(data.progress.levels).filter((entry) => entry?.done);
      return {
        done: entries.length,
        total: totalLevels,
        stars: entries.reduce((sum, entry) => sum + (entry.stars || 0), 0),
      };
    },
    reset() { data = clone(DEFAULTS); save(); },
  };
}

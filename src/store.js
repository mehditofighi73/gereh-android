import { getAchievementSummary, getDailyStreak } from './core/achievements.js';

const KEY = 'gereh.v1';
const LEGACY_KEY = 'girih.v1';
const DEFAULTS = {
  settings: { lang: 'fa', theme: 'dark', sound: true, haptics: true },
  progress: { levels: {}, daily: {} },
  studio: { saved: [] },
  motif: { saved: [] },
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeBackup(backup) {
  if (!isRecord(backup) || backup.schema !== 1 || !isRecord(backup.settings) || !isRecord(backup.progress)) return null;
  if (!isRecord(backup.progress.levels) || !isRecord(backup.progress.daily)) return null;
  const settings = backup.settings;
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
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isRecord(entry) || typeof entry.done !== 'boolean') return null;
    if (entry.time != null && (!Number.isFinite(entry.time) || entry.time < 0)) return null;
    daily[date] = { ...entry };
  }

  return {
    settings: { ...DEFAULTS.settings, ...settings },
    progress: { levels, daily },
    studio: backup.studio === undefined ? null : normalizeStudioData(backup.studio),
    motif: backup.motif === undefined ? null : normalizeMotifData(backup.motif),
  };
}

function normalizeStudioData(studio) {
  const saved = Array.isArray(studio?.saved) ? studio.saved : [];
  return {
    saved: saved
      .filter((entry) => entry && typeof entry.id === 'string' &&
        typeof entry.name === 'string' && typeof entry.code === 'string' &&
        /^G1-[A-Za-z0-9_-]+$/.test(entry.code) && entry.code.length <= 4096)
      .slice(0, 30)
      .map((entry) => ({
        id: entry.id.slice(0, 80),
        name: entry.name.slice(0, 60),
        code: entry.code,
        createdAt: typeof entry.createdAt === 'string' && Number.isFinite(Date.parse(entry.createdAt)) ? entry.createdAt : '',
      })),
  };
}

function normalizeMotifData(motif) {
  const saved = Array.isArray(motif?.saved) ? motif.saved : [];
  return {
    saved: saved
      .filter((entry) => entry && typeof entry.id === 'string' &&
        typeof entry.name === 'string' && typeof entry.code === 'string' &&
        /^M1-[A-Za-z0-9_-]+$/.test(entry.code) && entry.code.length <= 2048)
      .slice(0, 30)
      .map((entry) => ({
        id: entry.id.slice(0, 80),
        name: entry.name.slice(0, 60),
        code: entry.code,
        createdAt: typeof entry.createdAt === 'string' && Number.isFinite(Date.parse(entry.createdAt)) ? entry.createdAt : '',
      })),
  };
}

export function createStore(storage = globalThis.localStorage) {
  let data = clone(DEFAULTS);
  let migrated = false;
  try {
    const raw = storage?.getItem(KEY) || storage?.getItem(LEGACY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      data = {
        settings: { ...DEFAULTS.settings, ...(parsed.settings || {}) },
        progress: {
          levels: (parsed.progress && parsed.progress.levels) || {},
          daily: (parsed.progress && parsed.progress.daily) || {},
        },
        studio: normalizeStudioData(parsed.studio),
        motif: normalizeMotifData(parsed.motif),
      };
      migrated = !storage?.getItem(KEY);
    }
  } catch {
    data = clone(DEFAULTS);
  }

  function save() {
    try {
      if (!storage?.setItem) return false;
      storage.setItem(KEY, JSON.stringify(data));
      return true;
    } catch {
      // Storage can be unavailable or full; gameplay remains available.
      return false;
    }
  }

  if (migrated) save();

  return {
    getSetting(key, fallback) { return data.settings[key] ?? fallback; },
    setSetting(key, value) { data.settings[key] = value; save(); },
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
    savedStudioLevels() { return clone(data.studio.saved); },
    savedMotifs() { return clone(data.motif.saved); },
    saveMotif(entry) {
      if (!entry || typeof entry.id !== 'string' || typeof entry.name !== 'string' ||
          typeof entry.code !== 'string' || !/^M1-[A-Za-z0-9_-]+$/.test(entry.code) ||
          entry.code.length > 2048) return false;
      const clean = {
        id: entry.id.slice(0, 80),
        name: entry.name.slice(0, 60),
        code: entry.code,
        createdAt: typeof entry.createdAt === 'string' && Number.isFinite(Date.parse(entry.createdAt))
          ? entry.createdAt
          : new Date().toISOString(),
      };
      const previous = data.motif.saved;
      data.motif.saved = [clean, ...previous.filter((item) => item.id !== clean.id)].slice(0, 30);
      if (!save()) {
        data.motif.saved = previous;
        return false;
      }
      return true;
    },
    removeMotif(id) {
      const previous = data.motif.saved;
      const next = previous.filter((item) => item.id !== id);
      if (next.length === previous.length) return false;
      data.motif.saved = next;
      if (!save()) {
        data.motif.saved = previous;
        return false;
      }
      return true;
    },
    saveStudioLevel(entry) {
      if (!entry || typeof entry.id !== 'string' || typeof entry.name !== 'string' ||
          typeof entry.code !== 'string' || !/^G1-[A-Za-z0-9_-]+$/.test(entry.code) ||
          entry.code.length > 4096) return false;
      const clean = {
        id: entry.id.slice(0, 80),
        name: entry.name.slice(0, 60),
        code: entry.code,
        createdAt: typeof entry.createdAt === 'string' && Number.isFinite(Date.parse(entry.createdAt))
          ? entry.createdAt
          : new Date().toISOString(),
      };
      const previous = data.studio.saved;
      data.studio.saved = [clean, ...previous.filter((item) => item.id !== clean.id)].slice(0, 30);
      if (!save()) {
        data.studio.saved = previous;
        return false;
      }
      return true;
    },
    removeStudioLevel(id) {
      const previous = data.studio.saved;
      const next = previous.filter((item) => item.id !== id);
      if (next.length === previous.length) return false;
      data.studio.saved = next;
      if (!save()) {
        data.studio.saved = previous;
        return false;
      }
      return true;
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
    exportData() {
      return { schema: 1, exportedAt: new Date().toISOString(), ...clone(data) };
    },
    importData(backup) {
      const normalized = normalizeBackup(backup);
      if (!normalized) return false;
      data = {
        ...normalized,
        studio: normalized.studio ?? data.studio,
        motif: normalized.motif ?? data.motif,
      };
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

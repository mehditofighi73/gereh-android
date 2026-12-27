import { getAchievementSummary, getDailyStreak, getExperience } from './core/achievements.js';
import { getPlayerProfile, REWARDS, BONUS_UNLOCK_XP } from './core/progression.js';
import { ADAPTIVE_TIERS, getAdaptiveProfile, normalizeAdaptiveHistory } from './core/adaptive.js';
import { computeKnotworkUnlockState, defaultKnotworkState, normalizeKnotworkState } from './core/knotwork.js';
import { normalizeWorkshopState } from './core/workshop.js';
import { getExtendedAchievements, getActiveMissions } from './core/missions.js';
import { localDateKey } from './core/daily-calendar.js';

const KEY = 'gereh.v1';
const LEGACY_KEY = 'girih.v1';
const RECOVERY_KEY = 'gereh.v1.recovery';
const RESTORE_POINT_KEY = 'gereh.v1.restore-point';
const DEFAULTS = {
  settings: { lang: 'fa', theme: 'dark', sound: true, soundStyle: 'oud', zen: false, haptics: true, symbols: true, colorblind: false, reducedMotion: false, tutorialDone: false, symmetryIntroSeen: false, autoUpdateCheck: true, autoDownloadUpdate: true, updateOnMetered: false, lastSeenVersion: null, cosmetics: { theme: 'theme-lapis', ornament: null, avatar: 'default', badge: null } },
  progress: {
    levels: {},
    mirror: {},
    bridge: {},
    daily: {},
    bonus: { done: false, bestTime: null, bestMoves: null, stars: 0 },
    adaptiveHistory: [],
    knowledgeQuiz: { seen: [] },
    knotwork: defaultKnotworkState(),
    workshop: { items: [] },
    live: { solved: 0, uniqueSolved: 0, fingerprints: [] },
    stats: { fastSolves: 0, hardSolves: 0, dailyDates: {} },
  },
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isSafeObjectKey(key) {
  return typeof key === 'string' && key.length > 0 && key.length <= 128 && !FORBIDDEN_KEYS.has(key);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Safely parse external backup JSON text, enforcing byte size limits and
 * ensuring the root value is a plain JSON object.
 */
export function parseBackupJson(rawText, maxBytes = MAX_BACKUP_BYTES) {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  if (rawText.length > maxBytes) return null;
  try {
    const parsed = JSON.parse(rawText);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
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

function normalizeKnowledgeQuiz(value, strict = false) {
  if (value === undefined || value === null) return { seen: [] };
  if (!isRecord(value) || (value.seen !== undefined && !Array.isArray(value.seen))) return strict ? null : { seen: [] };
  const seen = value.seen ?? [];
  if (seen.length > 300 || seen.some((id) => typeof id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(id))) {
    return strict ? null : { seen: [] };
  }
  return { seen: [...new Set(seen)] };
}

function normalizeBackup(backup) {
  if (!isRecord(backup) || backup.schema !== 1 || !isRecord(backup.settings) || !isRecord(backup.progress)) return null;
  if (!isRecord(backup.progress.levels) || !isRecord(backup.progress.daily)) return null;
  const settings = backup.settings;
  if (settings.cosmetics !== undefined && !isRecord(settings.cosmetics)) return null;
  if (settings.lang !== undefined && !['fa', 'en'].includes(settings.lang)) return null;
  if (settings.theme !== undefined && !['dark', 'light'].includes(settings.theme)) return null;
  if (settings.sound !== undefined && typeof settings.sound !== 'boolean') return null;
  if (settings.soundStyle !== undefined && !['oud', 'santur', 'chime'].includes(settings.soundStyle)) return null;
  if (settings.zen !== undefined && typeof settings.zen !== 'boolean') return null;
  if (settings.haptics !== undefined && typeof settings.haptics !== 'boolean') return null;
  if (settings.symbols !== undefined && typeof settings.symbols !== 'boolean') return null;
  if (settings.colorblind !== undefined && typeof settings.colorblind !== 'boolean') return null;
  if (settings.reducedMotion !== undefined && typeof settings.reducedMotion !== 'boolean') return null;
  if (settings.tutorialDone !== undefined && typeof settings.tutorialDone !== 'boolean') return null;
  if (settings.symmetryIntroSeen !== undefined && typeof settings.symmetryIntroSeen !== 'boolean') return null;
  if (settings.autoUpdateCheck !== undefined && typeof settings.autoUpdateCheck !== 'boolean') return null;
  if (settings.autoDownloadUpdate !== undefined && typeof settings.autoDownloadUpdate !== 'boolean') return null;
  if (settings.updateOnMetered !== undefined && typeof settings.updateOnMetered !== 'boolean') return null;
  if (settings.lastSeenVersion !== undefined && settings.lastSeenVersion !== null &&
      (typeof settings.lastSeenVersion !== 'string' ||
       !/^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(settings.lastSeenVersion))) return null;

  const levels = {};
  for (const [id, entry] of Object.entries(backup.progress.levels)) {
    if (!isSafeObjectKey(id) || !isRecord(entry) || typeof entry.done !== 'boolean') return null;
    if (entry.bestTime != null && (!Number.isFinite(entry.bestTime) || entry.bestTime < 0)) return null;
    if (entry.bestMoves != null && (!Number.isInteger(entry.bestMoves) || entry.bestMoves < 0)) return null;
    if (entry.stars !== undefined && (!Number.isInteger(entry.stars) || entry.stars < 0 || entry.stars > 3)) return null;
    if (entry.chapter !== undefined && (!Number.isInteger(entry.chapter) || entry.chapter < 1 || entry.chapter > 12)) return null;
    levels[id] = {
      done: entry.done,
      bestTime: entry.bestTime ?? null,
      bestMoves: entry.bestMoves ?? null,
      stars: entry.stars ?? 0,
      ...(entry.chapter === undefined ? {} : { chapter: entry.chapter }),
    };
  }

  const normalizePack = (raw) => {
    const pack = {};
    if (raw !== undefined) {
      if (!isRecord(raw)) return null;
      for (const [id, entry] of Object.entries(raw)) {
        if (!isSafeObjectKey(id) || !isRecord(entry) || typeof entry.done !== 'boolean') return null;
        if (entry.bestTime != null && (!Number.isFinite(entry.bestTime) || entry.bestTime < 0)) return null;
        if (entry.bestMoves != null && (!Number.isInteger(entry.bestMoves) || entry.bestMoves < 0)) return null;
        if (entry.stars !== undefined && (!Number.isInteger(entry.stars) || entry.stars < 0 || entry.stars > 3)) return null;
        pack[id] = {
          done: entry.done,
          bestTime: entry.bestTime ?? null,
          bestMoves: entry.bestMoves ?? null,
          stars: entry.stars ?? 0,
        };
      }
    }
    return pack;
  };
  const mirror = normalizePack(backup.progress.mirror);
  if (!mirror) return null;
  const bridge = normalizePack(backup.progress.bridge);
  if (!bridge) return null;

  const daily = {};
  for (const [date, entry] of Object.entries(backup.progress.daily)) {
    if (!isSafeObjectKey(date) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !isRecord(entry) || typeof entry.done !== 'boolean') return null;
    if (entry.time != null && (!Number.isFinite(entry.time) || entry.time < 0)) return null;
    if (entry.moves != null && (!Number.isInteger(entry.moves) || entry.moves < 0)) return null;
    if (entry.adaptiveTier !== undefined && !ADAPTIVE_TIERS.includes(entry.adaptiveTier)) return null;
    const normalized = { done: entry.done };
    if (entry.time != null) normalized.time = entry.time;
    if (entry.moves != null) normalized.moves = entry.moves;
    if (entry.adaptiveTier !== undefined) normalized.adaptiveTier = entry.adaptiveTier;
    daily[date] = normalized;
  }

  const bonus = normalizeBonusProgress(backup.progress.bonus, true);
  if (!bonus) return null;
  if (bonus.done && getExperience({ levels, daily }) < BONUS_UNLOCK_XP) return null;
  const adaptiveHistory = normalizeAdaptiveHistory(backup.progress.adaptiveHistory, true);
  if (!adaptiveHistory) return null;
  const knowledgeQuiz = normalizeKnowledgeQuiz(backup.progress.knowledgeQuiz, true);
  if (!knowledgeQuiz) return null;
  const knotwork = normalizeKnotworkState(backup.progress.knotwork, true);
  if (!knotwork) return null;
  const workshop = normalizeWorkshopState(backup.progress.workshop, true);
  if (!workshop) return null;
  const live = normalizeLiveState(backup.progress.live, true);
  if (!live) return null;
  const stats = normalizeStatsState(backup.progress.stats, true);
  if (!stats) return null;
  const progress = { levels, mirror, bridge, daily, bonus, adaptiveHistory, knowledgeQuiz, knotwork, workshop, live, stats };
  return {
    settings: {
      lang: settings.lang ?? DEFAULTS.settings.lang,
      theme: settings.theme ?? DEFAULTS.settings.theme,
      sound: settings.sound ?? DEFAULTS.settings.sound,
      soundStyle: settings.soundStyle ?? DEFAULTS.settings.soundStyle,
      zen: settings.zen ?? DEFAULTS.settings.zen,
      haptics: settings.haptics ?? DEFAULTS.settings.haptics,
      symbols: settings.symbols ?? DEFAULTS.settings.symbols,
      colorblind: settings.colorblind ?? DEFAULTS.settings.colorblind,
      reducedMotion: settings.reducedMotion ?? DEFAULTS.settings.reducedMotion,
      tutorialDone: settings.tutorialDone ?? DEFAULTS.settings.tutorialDone,
      symmetryIntroSeen: settings.symmetryIntroSeen ?? DEFAULTS.settings.symmetryIntroSeen,
      autoUpdateCheck: settings.autoUpdateCheck ?? DEFAULTS.settings.autoUpdateCheck,
      autoDownloadUpdate: settings.autoDownloadUpdate ?? DEFAULTS.settings.autoDownloadUpdate,
      updateOnMetered: settings.updateOnMetered ?? DEFAULTS.settings.updateOnMetered,
      lastSeenVersion: settings.lastSeenVersion ?? DEFAULTS.settings.lastSeenVersion,
      cosmetics: normalizeCosmetics(settings.cosmetics, progress),
    },
    progress,
  };
}

function normalizeLiveState(raw, strict = false) {
  const empty = { solved: 0, uniqueSolved: 0, fingerprints: [] };
  if (raw === undefined || raw === null) return empty;
  if (!isRecord(raw)) return strict ? null : empty;
  const solved = raw.solved === undefined ? 0 : raw.solved;
  const uniqueSolved = raw.uniqueSolved === undefined ? 0 : raw.uniqueSolved;
  if (!Number.isInteger(solved) || solved < 0) return strict ? null : empty;
  if (!Number.isInteger(uniqueSolved) || uniqueSolved < 0) return strict ? null : empty;
  const fps = raw.fingerprints === undefined ? [] : raw.fingerprints;
  if (!Array.isArray(fps) || fps.length > 300 || fps.some((s) => typeof s !== 'string' || s.length > 400)) {
    return strict ? null : empty;
  }
  return { solved, uniqueSolved, fingerprints: [...new Set(fps)].slice(-200) };
}

function normalizeStatsState(raw, strict = false) {
  const empty = { fastSolves: 0, hardSolves: 0, dailyDates: {} };
  if (raw === undefined || raw === null) return empty;
  if (!isRecord(raw)) return strict ? null : empty;
  const fastSolves = raw.fastSolves === undefined ? 0 : raw.fastSolves;
  const hardSolves = raw.hardSolves === undefined ? 0 : raw.hardSolves;
  if (!Number.isInteger(fastSolves) || fastSolves < 0) return strict ? null : empty;
  if (!Number.isInteger(hardSolves) || hardSolves < 0) return strict ? null : empty;
  const dailyDates = {};
  if (raw.dailyDates !== undefined) {
    if (!isRecord(raw.dailyDates)) return strict ? null : empty;
    const keys = Object.keys(raw.dailyDates).slice(-120);
    for (const k of keys) {
      if (!isSafeObjectKey(k) || !/^\d{4}-\d{2}-\d{2}$/.test(k)) return strict ? null : empty;
      const row = raw.dailyDates[k];
      if (!isRecord(row)) return strict ? null : empty;
      dailyDates[k] = {
        solves: Math.max(0, Math.floor(Number(row.solves) || 0)),
        perfect: Math.max(0, Math.floor(Number(row.perfect) || 0)),
        mirror: Math.max(0, Math.floor(Number(row.mirror) || 0)),
        live: Math.max(0, Math.floor(Number(row.live) || 0)),
      };
    }
  }
  return { fastSolves, hardSolves, dailyDates };
}

export function createStore(storage) {
  if (storage === undefined) {
    try { storage = globalThis.localStorage; } catch { storage = null; }
  }
  let data = clone(DEFAULTS);
  let migrated = false;
  let lastSaveSucceeded = Boolean(storage);
  let recoveryNeeded = false;
  let corruptCurrentRaw = null;
  const explicitSettings = new Set();
  let parsed = null;
  let loadedKey = null;
  for (const key of [KEY, LEGACY_KEY]) {
    let raw;
    try { raw = storage?.getItem(key); } catch { lastSaveSucceeded = false; break; }
    if (!raw) continue;
    try {
      const candidate = JSON.parse(raw);
      if (!isRecord(candidate)) throw new Error('Stored game data is not an object.');
      parsed = candidate;
      loadedKey = key;
      break;
    } catch {
      if (key === KEY) {
        recoveryNeeded = true;
        corruptCurrentRaw = raw;
      }
    }
  }
  try {
    if (parsed) {
      const rawProgress = isRecord(parsed?.progress) ? parsed.progress : {};
      const safeLevels = isRecord(rawProgress.levels) ? rawProgress.levels : {};
      const safeMirror = isRecord(rawProgress.mirror) ? rawProgress.mirror : {};
      const safeBridge = isRecord(rawProgress.bridge) ? rawProgress.bridge : {};
      const safeDaily = isRecord(rawProgress.daily) ? rawProgress.daily : {};
      const progress = {
        levels: safeLevels,
        mirror: safeMirror,
        bridge: safeBridge,
        daily: safeDaily,
        bonus: normalizeBonusProgress(rawProgress.bonus),
        adaptiveHistory: normalizeAdaptiveHistory(rawProgress.adaptiveHistory),
        knowledgeQuiz: normalizeKnowledgeQuiz(rawProgress.knowledgeQuiz),
        knotwork: normalizeKnotworkState(rawProgress.knotwork),
        workshop: normalizeWorkshopState(rawProgress.workshop),
        live: normalizeLiveState(rawProgress.live),
        stats: normalizeStatsState(rawProgress.stats),
      };
      if (progress.bonus.done && getExperience({ levels: progress.levels, daily: progress.daily }) < BONUS_UNLOCK_XP) {
        progress.bonus = normalizeBonusProgress(undefined);
      }
      const settings = isRecord(parsed?.settings) ? parsed.settings : {};
      for (const k of Object.keys(settings)) {
        if (isSafeObjectKey(k) && settings[k] !== undefined) explicitSettings.add(k);
      }
      const hasCompletedLevels = Object.values(progress.levels).some((entry) => entry?.done);
      const tutorialDone = settings.tutorialDone === undefined ? hasCompletedLevels : Boolean(settings.tutorialDone);
      data = {
        settings: {
          ...DEFAULTS.settings,
          ...settings,
          colorblind: Boolean(settings.colorblind),
          reducedMotion: Boolean(settings.reducedMotion),
          tutorialDone,
          symmetryIntroSeen: Boolean(settings.symmetryIntroSeen),
          cosmetics: normalizeCosmetics(settings.cosmetics, progress),
        },
        progress,
      };
      migrated = loadedKey === LEGACY_KEY || settings.tutorialDone === undefined;
    }
  } catch {
    data = clone(DEFAULTS);
  }

  function save() {
    try {
      if (!storage) throw new Error('Persistent storage is unavailable.');
      if (corruptCurrentRaw !== null && !storage.getItem(RECOVERY_KEY)) {
        storage.setItem(RECOVERY_KEY, corruptCurrentRaw);
      }
      storage.setItem(KEY, JSON.stringify(data));
      lastSaveSucceeded = true;
      return true;
    } catch {
      lastSaveSucceeded = false;
      try {
        if (typeof globalThis.dispatchEvent === 'function' && typeof Event === 'function') {
          globalThis.dispatchEvent(new Event('gereh:storage-error'));
        }
      } catch {
        // Reporting a storage failure must never interrupt gameplay.
      }
      return false;
    }
  }

  // Preserve corrupt bytes unless a valid legacy save can be migrated over them.
  if (migrated && !(recoveryNeeded && loadedKey !== LEGACY_KEY)) save();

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
    storageStatus() { return { available: Boolean(storage), lastSaveSucceeded }; },
    getSetting(key, fallback) { return data.settings[key] ?? fallback; },
    hasExplicitSetting(key) { return explicitSettings.has(key); },
    setSetting(key, value) {
      if (!isSafeObjectKey(key)) return;
      data.settings[key] = value;
      explicitSettings.add(key);
      save();
    },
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
      const firstCompletion = !prev.done;
      const next = {
        done: true,
        bestTime: prev.bestTime == null ? result.time : Math.min(prev.bestTime, result.time),
        bestMoves: prev.bestMoves == null ? result.moves : Math.min(prev.bestMoves, result.moves),
        stars: Math.max(prev.stars || 0, result.stars),
      };
      if (Number.isInteger(result.chapter)) next.chapter = result.chapter;
      data.progress.levels[id] = next;
      if (
        firstCompletion
        && Number.isInteger(result.par) && result.par > 0
        && Number.isInteger(result.difficulty) && result.difficulty >= 1 && result.difficulty <= 5
      ) {
        data.progress.adaptiveHistory = normalizeAdaptiveHistory([
          ...data.progress.adaptiveHistory,
          {
            levelId: id,
            moves: result.moves,
            par: result.par,
            time: result.time,
            stars: result.stars,
            difficulty: result.difficulty,
          },
        ]);
      }
      save();
      return {
        record: next,
        newBest: prev.bestTime == null || result.time < prev.bestTime,
        firstCompletion,
      };
    },
    mirrorResult(id) { return data.progress.mirror[id] || null; },
    isMirrorDone(id) { return Boolean(data.progress.mirror[id]?.done); },
    recordMirror(id, result) {
      const prev = data.progress.mirror[id] || { done: false, bestTime: null, bestMoves: null, stars: 0 };
      const firstCompletion = !prev.done;
      const next = {
        done: true,
        bestTime: prev.bestTime == null ? result.time : Math.min(prev.bestTime, result.time),
        bestMoves: prev.bestMoves == null ? result.moves : Math.min(prev.bestMoves, result.moves),
        stars: Math.max(prev.stars || 0, result.stars),
      };
      data.progress.mirror[id] = next;
      save();
      return {
        record: next,
        newBest: prev.bestTime == null || result.time < prev.bestTime,
        firstCompletion,
      };
    },
    bridgeResult(id) { return data.progress.bridge[id] || null; },
    isBridgeDone(id) { return Boolean(data.progress.bridge[id]?.done); },
    recordBridge(id, result) {
      const prev = data.progress.bridge[id] || { done: false, bestTime: null, bestMoves: null, stars: 0 };
      const firstCompletion = !prev.done;
      const next = {
        done: true,
        bestTime: prev.bestTime == null ? result.time : Math.min(prev.bestTime, result.time),
        bestMoves: prev.bestMoves == null ? result.moves : Math.min(prev.bestMoves, result.moves),
        stars: Math.max(prev.stars || 0, result.stars),
      };
      data.progress.bridge[id] = next;
      save();
      return {
        record: next,
        newBest: prev.bestTime == null || result.time < prev.bestTime,
        firstCompletion,
      };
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
    adaptiveHistory() { return data.progress.adaptiveHistory.map((attempt) => ({ ...attempt })); },
    knowledgeQuizSeenIds() { return [...data.progress.knowledgeQuiz.seen]; },
    markKnowledgeQuestionSeen(id) {
      if (typeof id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(id)) return false;
      if (data.progress.knowledgeQuiz.seen.includes(id)) return false;
      if (data.progress.knowledgeQuiz.seen.length >= 300) return false;
      data.progress.knowledgeQuiz.seen.push(id);
      save();
      return true;
    },
    adaptiveProfile() { return getAdaptiveProfile(data.progress.adaptiveHistory); },
    dailyResult(dateKey) { return data.progress.daily[dateKey] || null; },
    setDailyAdaptiveTier(dateKey, tier) {
      if (!ADAPTIVE_TIERS.includes(tier)) return false;
      const prev = data.progress.daily[dateKey] || { done: false };
      if (prev.done && prev.adaptiveTier && prev.adaptiveTier !== tier) return false;
      data.progress.daily[dateKey] = { ...prev, adaptiveTier: tier };
      save();
      return true;
    },
    recordDaily(dateKey, result) {
      const prev = data.progress.daily[dateKey];
      const isBetterAttempt = !prev?.done || prev.time == null || result.time < prev.time;
      const bestAttempt = isBetterAttempt
        ? { time: result.time, moves: result.moves }
        : { time: prev.time, moves: prev.moves };
      data.progress.daily[dateKey] = {
        ...(prev || {}),
        ...result,
        ...bestAttempt,
        adaptiveTier: prev?.adaptiveTier ?? result.adaptiveTier,
        done: true,
      };
      save();
    },
    dailyStreak(now = new Date()) { return getDailyStreak(data.progress.daily, now); },
    achievementSummary(now = new Date()) { return getAchievementSummary(data.progress, now); },
    extendedAchievements() { return getExtendedAchievements(data.progress); },
    missions(now = new Date()) { return getActiveMissions(data.progress, now); },
    knotworkState() { return clone(data.progress.knotwork); },
    knotworkUnlocks() { return computeKnotworkUnlockState(data.progress); },
    updateKnotworkPrefs(patch = {}) {
      const merged = normalizeKnotworkState({ ...data.progress.knotwork, ...patch });
      data.progress.knotwork = merged;
      save();
      return clone(merged);
    },
    markKnotworkSeen(tileIds = []) {
      const next = new Set(data.progress.knotwork.seenTileIds || []);
      let changed = false;
      for (const id of tileIds) {
        if (typeof id === 'string' && !next.has(id)) {
          next.add(id);
          changed = true;
        }
      }
      if (changed) {
        data.progress.knotwork.seenTileIds = [...next].slice(0, 500);
        save();
      }
      return data.progress.knotwork.seenTileIds.slice();
    },
    saveKnotworkArtwork(entry) {
      const state = computeKnotworkUnlockState(data.progress);
      const id = `art-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000).toString(36)}`;
      const item = {
        id,
        name: String(entry?.name || 'Gereh Artwork').trim().slice(0, 60) || 'Gereh Artwork',
        createdAt: localDateKey(new Date()),
        palette: data.progress.knotwork.activePalette,
        background: data.progress.knotwork.background,
        lineStyle: data.progress.knotwork.lineStyle,
        density: data.progress.knotwork.density,
        frame: data.progress.knotwork.frame,
        tileCount: state.unlockedCount,
        percent: state.percent,
      };
      data.progress.knotwork.artworks = [item, ...(data.progress.knotwork.artworks || [])].slice(0, 40);
      save();
      return clone(item);
    },
    renameKnotworkArtwork(id, name) {
      const clean = String(name || '').trim().slice(0, 60);
      if (!clean) return false;
      const target = (data.progress.knotwork.artworks || []).find((a) => a.id === id);
      if (!target) return false;
      target.name = clean;
      save();
      return true;
    },
    deleteKnotworkArtwork(id) {
      const list = data.progress.knotwork.artworks || [];
      const next = list.filter((a) => a.id !== id);
      if (next.length === list.length) return false;
      data.progress.knotwork.artworks = next;
      save();
      return true;
    },
    workshopItems() { return clone(data.progress.workshop.items || []); },
    saveWorkshopItem(item) {
      if (!item || !Array.isArray(item.strands) || !item.strands.length) return null;
      const id = `ws-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000).toString(36)}`;
      const clean = {
        id,
        title: String(item.title || 'Pattern').trim().slice(0, 60) || 'Pattern',
        w: Number.isInteger(item.w) ? Math.max(2, Math.min(12, item.w)) : 4,
        h: Number.isInteger(item.h) ? Math.max(2, Math.min(12, item.h)) : 4,
        preset: item.preset || 'shamsa',
        palette: item.palette || 'turquoise',
        folds: Number.isInteger(item.folds) ? Math.max(4, Math.min(16, item.folds)) : 8,
        createdAt: localDateKey(new Date()),
        strands: item.strands.slice(0, 16),
      };
      data.progress.workshop.items = [clean, ...(data.progress.workshop.items || [])].slice(0, 30);
      save();
      return clone(clean);
    },
    deleteWorkshopItem(id) {
      const list = data.progress.workshop.items || [];
      const next = list.filter((it) => it.id !== id);
      if (next.length === list.length) return false;
      data.progress.workshop.items = next;
      save();
      return true;
    },
    liveFingerprints() { return [...(data.progress.live.fingerprints || [])]; },
    recordLiveSolve(result = {}) {
      data.progress.live.solved = (data.progress.live.solved || 0) + 1;
      if (result.uniqueness === 'unique') {
        data.progress.live.uniqueSolved = (data.progress.live.uniqueSolved || 0) + 1;
      }
      if (result.fingerprint) {
        const set = new Set(data.progress.live.fingerprints || []);
        set.add(String(result.fingerprint).slice(0, 400));
        data.progress.live.fingerprints = [...set].slice(-200);
      }
      save();
      return clone(data.progress.live);
    },
    recordSolveStat(kind, meta = {}, now = new Date()) {
      const key = localDateKey(now);
      if (!data.progress.stats.dailyDates[key]) {
        data.progress.stats.dailyDates[key] = { solves: 0, perfect: 0, mirror: 0, live: 0 };
      }
      const row = data.progress.stats.dailyDates[key];
      row.solves += 1;
      if ((meta.stars || 0) >= 3) row.perfect += 1;
      if (kind === 'mirror') row.mirror += 1;
      if (kind === 'live') row.live += 1;
      if ((meta.stars || 0) >= 3 && Number.isFinite(meta.time) && meta.time > 0 && meta.time <= 20000) {
        data.progress.stats.fastSolves = (data.progress.stats.fastSolves || 0) + 1;
      }
      if ((meta.difficulty || 0) >= 4) {
        data.progress.stats.hardSolves = (data.progress.stats.hardSolves || 0) + 1;
      }
      // Trim dailyDates to recent 120 keys
      const keys = Object.keys(data.progress.stats.dailyDates).sort();
      while (keys.length > 120) {
        delete data.progress.stats.dailyDates[keys.shift()];
      }
      save();
    },
    playerProfile() { return getPlayerProfile(data.progress); },
    exportData() {
      return { schema: 1, exportedAt: new Date().toISOString(), ...clone(data) };
    },
    importData(backup) {
      const normalized = normalizeBackup(backup);
      if (!normalized) return false;
      data = normalized;
      explicitSettings.clear();
      if (isRecord(backup?.settings)) {
        for (const k of Object.keys(backup.settings)) {
          if (isSafeObjectKey(k) && backup.settings[k] !== undefined) explicitSettings.add(k);
        }
      }
      save();
      return true;
    },
    /**
     * Save a validated snapshot of the current data as a restore point.
     * Called automatically before a backup import replaces progress, so a
     * mistaken import can always be undone. The snapshot lives outside the
     * exported backup and survives importData/reset of the main record.
     */
    saveRestorePoint(now = new Date()) {
      const normalized = normalizeBackup({ schema: 1, settings: clone(data.settings), progress: clone(data.progress) });
      if (!normalized || !storage) return false;
      try {
        storage.setItem(RESTORE_POINT_KEY, JSON.stringify({
          savedAt: now instanceof Date ? now.toISOString() : new Date(now).toISOString(),
          backup: { schema: 1, ...normalized },
        }));
        return true;
      } catch {
        return false;
      }
    },
    restorePointInfo() {
      let raw;
      try { raw = storage?.getItem(RESTORE_POINT_KEY); } catch { return null; }
      if (!raw) return null;
      const parsed = parseBackupJson(raw);
      if (!parsed || typeof parsed.savedAt !== 'string' || !isRecord(parsed.backup)) return null;
      if (!normalizeBackup(parsed.backup)) return null;
      return { savedAt: parsed.savedAt };
    },
    restoreRestorePoint() {
      let raw;
      try { raw = storage?.getItem(RESTORE_POINT_KEY); } catch { return false; }
      if (!raw) return false;
      const parsed = parseBackupJson(raw);
      if (!parsed || !isRecord(parsed.backup)) return false;
      // importData re-validates with the same strict backup parser; a
      // corrupt snapshot therefore never touches current progress.
      return this.importData(parsed.backup);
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

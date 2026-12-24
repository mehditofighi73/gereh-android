import { getAchievementSummary, getDailyStreak, getExperience } from './core/achievements.js';
import { getPlayerProfile, REWARDS, BONUS_UNLOCK_XP } from './core/progression.js';
import { ADAPTIVE_TIERS, getAdaptiveProfile, normalizeAdaptiveHistory } from './core/adaptive.js';

const KEY = 'gereh.v1';
const LEGACY_KEY = 'girih.v1';
const DEFAULTS = {
  settings: { lang: 'fa', theme: 'dark', sound: true, soundStyle: 'oud', zen: false, haptics: true, symbols: true, colorblind: false, tutorialDone: false, symmetryIntroSeen: false, cosmetics: { theme: 'theme-lapis', ornament: null, avatar: 'default', badge: null } },
  progress: { levels: {}, mirror: {}, daily: {}, bonus: { done: false, bestTime: null, bestMoves: null, stars: 0 }, adaptiveHistory: [], knowledgeQuiz: { seen: [] } },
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
  if (settings.tutorialDone !== undefined && typeof settings.tutorialDone !== 'boolean') return null;
  if (settings.symmetryIntroSeen !== undefined && typeof settings.symmetryIntroSeen !== 'boolean') return null;

  const levels = {};
  for (const [id, entry] of Object.entries(backup.progress.levels)) {
    if (!id || !isRecord(entry) || typeof entry.done !== 'boolean') return null;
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

  const mirror = {};
  if (backup.progress.mirror !== undefined) {
    if (!isRecord(backup.progress.mirror)) return null;
    for (const [id, entry] of Object.entries(backup.progress.mirror)) {
      if (!id || !isRecord(entry) || typeof entry.done !== 'boolean') return null;
      if (entry.bestTime != null && (!Number.isFinite(entry.bestTime) || entry.bestTime < 0)) return null;
      if (entry.bestMoves != null && (!Number.isInteger(entry.bestMoves) || entry.bestMoves < 0)) return null;
      if (entry.stars !== undefined && (!Number.isInteger(entry.stars) || entry.stars < 0 || entry.stars > 3)) return null;
      mirror[id] = {
        done: entry.done,
        bestTime: entry.bestTime ?? null,
        bestMoves: entry.bestMoves ?? null,
        stars: entry.stars ?? 0,
      };
    }
  }

  const daily = {};
  for (const [date, entry] of Object.entries(backup.progress.daily)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isRecord(entry) || typeof entry.done !== 'boolean') return null;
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
  const progress = { levels, mirror, daily, bonus, adaptiveHistory, knowledgeQuiz };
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
      tutorialDone: settings.tutorialDone ?? DEFAULTS.settings.tutorialDone,
      symmetryIntroSeen: settings.symmetryIntroSeen ?? DEFAULTS.settings.symmetryIntroSeen,
      cosmetics: normalizeCosmetics(settings.cosmetics, progress),
    },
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
        mirror: (parsed.progress && isRecord(parsed.progress.mirror) && parsed.progress.mirror) || {},
        daily: (parsed.progress && parsed.progress.daily) || {},
        bonus: normalizeBonusProgress(parsed.progress && parsed.progress.bonus),
        adaptiveHistory: normalizeAdaptiveHistory(parsed.progress && parsed.progress.adaptiveHistory),
        knowledgeQuiz: normalizeKnowledgeQuiz(parsed.progress && parsed.progress.knowledgeQuiz),
      };
      if (progress.bonus.done && getExperience({ levels: progress.levels, daily: progress.daily }) < BONUS_UNLOCK_XP) {
        progress.bonus = normalizeBonusProgress(undefined);
      }
      const settings = isRecord(parsed.settings) ? parsed.settings : {};
      const hasCompletedLevels = Object.values(progress.levels).some((entry) => entry?.done);
      const tutorialDone = settings.tutorialDone === undefined ? hasCompletedLevels : Boolean(settings.tutorialDone);
      data = {
        settings: {
          ...DEFAULTS.settings,
          ...settings,
          colorblind: Boolean(settings.colorblind),
          tutorialDone,
          symmetryIntroSeen: Boolean(settings.symmetryIntroSeen),
          cosmetics: normalizeCosmetics(settings.cosmetics, progress),
        },
        progress,
      };
      migrated = !storage?.getItem(KEY) || settings.tutorialDone === undefined;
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

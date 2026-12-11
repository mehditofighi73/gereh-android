export const ADAPTIVE_WINDOW = 6;
export const MIN_ADAPTIVE_SAMPLES = 3;
export const MAX_ADAPTIVE_HISTORY = 12;
export const ADAPTIVE_TIERS = Object.freeze(['supportive', 'balanced', 'challenging']);

const DAILY_PROFILES = Object.freeze({
  supportive: Object.freeze({ w: 5, h: 5, colors: 3, wallPattern: 'none', difficulty: 1, hintCount: 2, hintDurationMs: 5200 }),
  balanced: Object.freeze({ w: 6, h: 6, colors: 5, wallPattern: 'corners', difficulty: 3, hintCount: 1, hintDurationMs: 3400 }),
  challenging: Object.freeze({ w: 7, h: 7, colors: 5, wallPattern: 'scatter', difficulty: 4, hintCount: 1, hintDurationMs: 1900 }),
});

function isValidAttempt(entry) {
  return entry !== null && typeof entry === 'object' && !Array.isArray(entry)
    && typeof entry.levelId === 'string' && entry.levelId.length > 0
    && Number.isInteger(entry.moves) && entry.moves > 0
    && Number.isInteger(entry.par) && entry.par > 0
    && Number.isFinite(entry.time) && entry.time >= 0
    && Number.isInteger(entry.stars) && entry.stars >= 1 && entry.stars <= 3
    && Number.isInteger(entry.difficulty) && entry.difficulty >= 1 && entry.difficulty <= 5;
}

export function normalizeAdaptiveHistory(value, strict = false) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 200) return strict ? null : [];
  const normalized = [];
  for (const entry of value) {
    if (!isValidAttempt(entry)) {
      if (strict) return null;
      continue;
    }
    normalized.push({
      levelId: entry.levelId, moves: entry.moves, par: entry.par,
      time: entry.time, stars: entry.stars, difficulty: entry.difficulty,
    });
  }
  return normalized.slice(-MAX_ADAPTIVE_HISTORY);
}

export function getDailyDifficultyProfile(tier = 'balanced') {
  const selected = ADAPTIVE_TIERS.includes(tier) ? tier : 'balanced';
  return { tier: selected, ...DAILY_PROFILES[selected] };
}

export function getAdaptiveProfile(history = []) {
  const attempts = normalizeAdaptiveHistory(history).slice(-ADAPTIVE_WINDOW);
  const samples = attempts.length;
  if (!samples) {
    return { tier: 'balanced', samples: 0, requiredSamples: MIN_ADAPTIVE_SAMPLES, score: null, averageStars: null, averageMoveRatio: null };
  }

  const averageStars = attempts.reduce((sum, item) => sum + item.stars, 0) / samples;
  const averageMoveRatio = attempts.reduce((sum, item) => sum + item.moves / item.par, 0) / samples;
  const moveScore = Math.max(0, Math.min(100, 100 - ((averageMoveRatio - 1) * (100 / 0.55))));
  const starScore = (averageStars / 3) * 100;
  const score = Math.round(moveScore * 0.65 + starScore * 0.35);

  let tier = 'balanced';
  if (samples >= MIN_ADAPTIVE_SAMPLES) {
    if (score < 42) tier = 'supportive';
    else if (score >= 82 && averageStars >= 2.7 && averageMoveRatio <= 1.18) tier = 'challenging';
  }

  return {
    tier, samples, requiredSamples: MIN_ADAPTIVE_SAMPLES, score,
    averageStars: Math.round(averageStars * 100) / 100,
    averageMoveRatio: Math.round(averageMoveRatio * 100) / 100,
  };
}

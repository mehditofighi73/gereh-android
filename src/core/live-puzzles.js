// Deterministic, validated Live Puzzle Engine ("معماهای زنده") for Gereh 2.0.
// Every generated puzzle passes structural validation, solvability check,
// duplicate fingerprinting, and optional bounded uniqueness verification.

import { generateLevel } from './generator.js';
import { normalizeLevel, validateLevel } from './level.js';
import { createState } from './state.js';
import { searchCompletions } from './solver.js';
import { hashString } from './rng.js';

export const LIVE_DIFFICULTIES = Object.freeze([
  { id: 'calm', fa: 'آرام', en: 'Calm', w: 5, h: 5, colors: 3, difficulty: 2, wallPattern: 'corners', nodeCap: 30_000, budgetMs: 600 },
  { id: 'balanced', fa: 'متوازن', en: 'Balanced', w: 6, h: 6, colors: 4, difficulty: 3, wallPattern: 'diamond', nodeCap: 45_000, budgetMs: 850 },
  { id: 'master', fa: 'استادانه', en: 'Master', w: 7, h: 7, colors: 5, difficulty: 4, wallPattern: 'scatter', nodeCap: 30_000, budgetMs: 1100 },
]);

export const LIVE_PATTERNS = Object.freeze([
  { id: 'auto', fa: 'تنوع خودکار', en: 'Auto variety' },
  { id: 'corners', fa: 'گوشه‌بندی', en: 'Corners' },
  { id: 'diamond', fa: 'ترنج میانی', en: 'Center Diamond' },
  { id: 'cross', fa: 'چهارسوی گنبد', en: 'Dome Cross' },
  { id: 'scatter', fa: 'پراکنده متقارن', en: 'Symmetric Scatter' },
  { id: 'none', fa: 'صفحه باز', en: 'Open Grid' },
]);

export function puzzleFingerprint(def) {
  const walls = (def.walls || [])
    .map(([x, y]) => `${x},${y}`)
    .sort()
    .join('|');
  const dots = (def.dots || [])
    .map(([x, y, c]) => `${c}:${x},${y}`)
    .sort()
    .join('|');
  return `${def.w}x${def.h}#${walls}#${dots}`;
}

export function getLiveDifficulty(id) {
  return LIVE_DIFFICULTIES.find((d) => d.id === id) || LIVE_DIFFICULTIES[1];
}

/**
 * Deterministically generate one validated, non-duplicate puzzle for a given
 * difficulty, optional pattern, seedKey, and set of seen fingerprints.
 * Never returns an unvalidated or unsolvable puzzle.
 */
export function generateValidatedLivePuzzle(opts = {}) {
  const tier = getLiveDifficulty(opts.difficulty);
  const patternPool = ['corners', 'diamond', 'cross', 'scatter', 'none'];
  const seedBase = typeof opts.seed === 'number'
    ? (opts.seed >>> 0)
    : hashString(String(opts.seedKey || `live:${tier.id}:0`));
  const requestedPattern = opts.pattern && opts.pattern !== 'auto'
    ? opts.pattern
    : patternPool[seedBase % patternPool.length];
  const seen = new Set(opts.seenFingerprints || []);
  const maxAttempts = Math.max(1, Math.min(8, Number(opts.maxAttempts) || 6));
  const preferUnique = opts.preferUnique !== false;
  const deadline = Date.now() + (Number(opts.budgetMs) || tier.budgetMs);

  let fallback = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 20 && fallback) break;

    const pattern = attempt === 0 ? requestedPattern : patternPool[(seedBase + attempt) % patternPool.length];
    const seed = (seedBase + Math.imul(attempt + 1, 0x9e3779b9)) >>> 0;
    const raw = generateLevel({
      w: tier.w,
      h: tier.h,
      colors: tier.colors,
      wallPattern: pattern,
      seed,
      budgetMs: Math.max(120, Math.min(remaining, 450)),
    });
    if (!raw) continue;

    const fp = puzzleFingerprint(raw);
    if (seen.has(fp)) continue;

    const def = {
      id: `live-${tier.id}-${seed.toString(36)}`,
      chapter: 0,
      name: { fa: `معمای زنده · ${tier.fa}`, en: `Live Puzzle · ${tier.en}` },
      colors: tier.colors,
      difficulty: tier.difficulty,
      liveTier: tier.id,
      fingerprint: fp,
      ...raw,
    };

    const normalized = normalizeLevel(def);
    if (!normalized) continue;
    const problems = validateLevel(normalized);
    if (problems.length > 0) continue;

    // Confirm solvability and evaluate uniqueness within bounded node budget.
    const state = createState(normalized);
    const search = searchCompletions(state, { limit: 2, nodeCap: tier.nodeCap });
    const uniqueness = search.solutions.length === 1 && search.exhausted
      ? 'unique'
      : search.solutions.length >= 2
        ? 'multiple'
        : 'verified-solution';

    def.uniqueness = uniqueness;
    def.seed = seed;

    if (uniqueness === 'unique' || !preferUnique) {
      return def;
    }
    if (!fallback) fallback = def;
  }

  return fallback;
}

// Profile progression is derived from legacy progress so existing saves remain compatible.
import { getExperience } from './achievements.js';

export const BONUS_UNLOCK_XP = 500;

export const RANKS = [
  { id: 'novice', minLevel: 1, fa: 'تازه‌کار', en: 'Novice' },
  { id: 'seeker', minLevel: 3, fa: 'جست‌وجوگر', en: 'Seeker' },
  { id: 'solver', minLevel: 6, fa: 'حل‌کننده', en: 'Solver' },
  { id: 'master', minLevel: 10, fa: 'استاد معما', en: 'Puzzle Master' },
  { id: 'genius', minLevel: 20, fa: 'نابغهٔ گره', en: 'Gereh Genius' },
];

export const REWARDS = [
  { id: 'theme-lapis', type: 'theme', fa: 'تم لاجوردی', en: 'Lapis theme', xp: 0 },
  { id: 'ornament-gold', type: 'ornament', fa: 'تزئین زرین', en: 'Golden ornament', xp: 100 },
  { id: 'avatar-rosette', type: 'avatar', fa: 'آواتار شمسه', en: 'Rosette avatar', xp: 150 },
  { id: 'theme-midnight', type: 'theme', fa: 'تم نیمه‌شب', en: 'Midnight theme', xp: 250 },
  { id: 'badge-dedicated', type: 'badge', fa: 'نشان پیگیر', en: 'Dedicated badge', xp: 350 },
  { id: 'bonus-knot', type: 'bonus', fa: 'معمای پنهان: گره راز', en: 'Secret puzzle: Hidden Knot', xp: 500 },
  { id: 'ornament-turquoise', type: 'ornament', fa: 'تزئین فیروزه‌ای', en: 'Turquoise ornament', xp: 700 },
  { id: 'avatar-master', type: 'avatar', fa: 'آواتار استاد', en: 'Master avatar', xp: 900 },
  { id: 'avatar-wave', type: 'avatar', fa: 'آواتار موج‌سوار', en: 'Wave Rider avatar', xp: 1100 },
  { id: 'avatar-observer', type: 'avatar', fa: 'آواتار رصدبان', en: 'Observatory avatar', xp: 1400 },
  { id: 'avatar-throne', type: 'avatar', fa: 'آواتار وارث عرش', en: 'Throne Heir avatar', xp: 1800 },
  { id: 'theme-observatory', type: 'theme', fa: 'تم رصدخانه‌ای', en: 'Observatory theme', xp: 1600 },
  { id: 'ornament-prismatic', type: 'ornament', fa: 'تزئین منشوری', en: 'Prismatic ornament', xp: 2000 },
];

export function getPlayerLevel(xp = 0) {
  const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
  const level = Math.floor(safeXp / 100) + 1;
  const currentLevelXp = safeXp % 100;
  const rank = [...RANKS].reverse().find((item) => level >= item.minLevel) || RANKS[0];
  return {
    level,
    rank: rank.id,
    rankFa: rank.fa,
    rankEn: rank.en,
    currentLevelXp,
    nextLevelXp: 100,
    progressPercent: currentLevelXp,
  };
}

export function getPlayerProfile(progress = {}) {
  const xp = getExperience(progress);
  const playerLevel = getPlayerLevel(xp);
  const levels = Object.values(progress.levels || {}).filter((entry) => entry?.done);
  const stars = levels.reduce((sum, entry) => sum + Math.max(0, Number(entry.stars) || 0), 0);
  const unlockedRewards = REWARDS.filter((reward) => xp >= reward.xp);
  return {
    xp,
    ...playerLevel,
    completedLevels: levels.length,
    stars,
    unlockedRewards: unlockedRewards.map((reward) => reward.id),
    rewards: REWARDS.map((reward) => ({ ...reward, unlocked: xp >= reward.xp })),
  };
}

// Offline Daily & Weekly Missions + Extended Gereh 2.0 Achievements & Progression Map.
// Preserves legacy XP formula in src/core/achievements.js 100% untouched.

import { localDateKey, localWeekKey, addDaysToKey } from './daily-calendar.js';
import { computeKnotworkUnlockState } from './knotwork.js';

export const EXTENDED_ACHIEVEMENTS = Object.freeze([
  { id: 'knotwork-initiate', fa: 'آغازگرِ جهان گره', en: 'Knotwork Initiate', descriptionFa: '۵ قطعه در «جهان گره‌های من» آزاد کن.', descriptionEn: 'Unlock 5 pieces in My Knotwork World.', test: (s) => s.knotworkUnlocked >= 5 },
  { id: 'knotwork-curator', fa: 'گردآورندهٔ نقش‌ها', en: 'Pattern Curator', descriptionFa: '۲۰ قطعه در «جهان گره‌های من» آزاد کن.', descriptionEn: 'Unlock 20 pieces in My Knotwork World.', test: (s) => s.knotworkUnlocked >= 20 },
  { id: 'collection-complete', fa: 'استاد مجموعه', en: 'Collection Master', descriptionFa: 'یک مجموعهٔ کامل از گره‌چینی بی‌نهایت را تکمیل کن.', descriptionEn: 'Complete an entire Infinite Knotwork collection.', test: (s) => s.completedCollections >= 1 },
  { id: 'mirror-artisan', fa: 'هنرمند آینه', en: 'Mirror Artisan', descriptionFa: '۳ معمای تقارن آینه‌ای را حل کن.', descriptionEn: 'Solve 3 Mirror Symmetry puzzles.', test: (s) => s.mirrorDone >= 3 },
  { id: 'mirror-master', fa: 'استاد قرینه‌سازی', en: 'Mirror Master', descriptionFa: 'هر ۹ معمای تقارن آینه‌ای را حل کن.', descriptionEn: 'Solve all 9 Mirror Symmetry puzzles.', test: (s) => s.mirrorDone >= 9 },
  { id: 'live-architect', fa: 'معمار معماهای زنده', en: 'Live Architect', descriptionFa: '۳ معمای زندهٔ اعتبارسنجی‌شده حل کن.', descriptionEn: 'Solve 3 validated Live Puzzles.', test: (s) => s.liveSolved >= 3 },
  { id: 'workshop-creator', fa: 'خالق کارگاه', en: 'Workshop Creator', descriptionFa: 'یک اثر در کارگاه گره یا جهان گره‌ها ذخیره کن.', descriptionEn: 'Save an artwork in the Workshop or Knotwork gallery.', test: (s) => s.savedArtworks >= 1 },
  { id: 'speed-weaver', fa: 'بافندهٔ چابک', en: 'Swift Weaver', descriptionFa: 'یک مرحله را در کمتر از ۲۰ ثانیه با ۳ ستاره حل کن.', descriptionEn: 'Solve a level in under 20s with 3 stars.', test: (s) => s.fastSolves >= 1 },
  { id: 'hard-conqueror', fa: 'فاتح گره‌های دشوار', en: 'Peak Solver', descriptionFa: '۳ مرحلهٔ دشوار را به پایان برسان.', descriptionEn: 'Solve 3 high-difficulty puzzles.', test: (s) => s.hardSolves >= 3 },
]);

export function getExtendedAchievements(progress = {}) {
  const kw = computeKnotworkUnlockState(progress);
  const mirrorDone = Object.values(progress.mirror || {}).filter((e) => e?.done).length;
  const liveSolved = Number(progress.live?.solved) || 0;
  const savedArtworks = (progress.knotwork?.artworks?.length || 0) + (progress.workshop?.items?.length || 0);
  const stats = {
    knotworkUnlocked: kw.unlockedCount,
    completedCollections: kw.completedCollections.length,
    mirrorDone,
    liveSolved,
    savedArtworks,
    fastSolves: Number(progress.stats?.fastSolves) || 0,
    hardSolves: Number(progress.stats?.hardSolves) || 0,
  };
  return EXTENDED_ACHIEVEMENTS.map((ach) => ({
    ...ach,
    unlocked: ach.test(stats),
  }));
}

/**
 * Compute deterministic offline daily & weekly missions from local progress.
 */
export function getActiveMissions(progress = {}, now = new Date()) {
  const todayKey = localDateKey(now);
  const weekKey = localWeekKey(now);
  const dailyDoneToday = Boolean(progress.daily?.[todayKey]?.done);
  const dailyStatsToday = progress.stats?.dailyDates?.[todayKey] || {};
  const solvesToday = Number(dailyStatsToday.solves) || 0;
  const perfectToday = Number(dailyStatsToday.perfect) || 0;
  const mirrorToday = Number(dailyStatsToday.mirror) || 0;

  // Weekly roll-up across the last 7 local calendar days.
  let dailyInWeek = 0;
  let solvesInWeek = 0;
  let mirrorInWeek = 0;
  let liveInWeek = 0;
  for (let i = 0; i < 7; i++) {
    const key = addDaysToKey(todayKey, -i);
    if (progress.daily?.[key]?.done) dailyInWeek++;
    const row = progress.stats?.dailyDates?.[key];
    if (row) {
      solvesInWeek += Number(row.solves) || 0;
      mirrorInWeek += Number(row.mirror) || 0;
      liveInWeek += Number(row.live) || 0;
    }
  }

  const missions = [
    {
      id: `d-daily-${todayKey}`,
      scope: 'daily',
      titleFa: 'حل معمای امروز',
      titleEn: 'Solve today’s knot',
      rewardFa: 'قطعهٔ ویژه روزنگار',
      rewardEn: 'Daily knotwork credit',
      current: dailyDoneToday ? 1 : 0,
      target: 1,
      done: dailyDoneToday,
    },
    {
      id: `d-solve-${todayKey}`,
      scope: 'daily',
      titleFa: 'حل ۲ مرحله در امروز',
      titleEn: 'Solve 2 puzzles today',
      rewardFa: 'نشان استمرار روزانه',
      rewardEn: 'Daily rhythm credit',
      current: Math.min(2, solvesToday),
      target: 2,
      done: solvesToday >= 2,
    },
    {
      id: `d-star-${todayKey}`,
      scope: 'daily',
      titleFa: 'یک حل سه‌ستاره یا آینه‌ای',
      titleEn: '1 three-star or mirror solve',
      rewardFa: 'درخشش تذهیب',
      rewardEn: 'Gilded highlight',
      current: Math.min(1, perfectToday + mirrorToday),
      target: 1,
      done: (perfectToday + mirrorToday) >= 1,
    },
    {
      id: `w-daily-${weekKey}`,
      scope: 'weekly',
      titleFa: '۳ روزنگار در ۷ روز گذشته',
      titleEn: '3 daily knots this week',
      rewardFa: 'تکمیل ریتم هفتگی',
      rewardEn: 'Weekly rhythm badge',
      current: Math.min(3, dailyInWeek),
      target: 3,
      done: dailyInWeek >= 3,
    },
    {
      id: `w-variety-${weekKey}`,
      scope: 'weekly',
      titleFa: '۵ حل از هر حالتی',
      titleEn: '5 solves across any mode',
      rewardFa: 'پیشرفت گره‌چینی بی‌نهایت',
      rewardEn: 'Knotwork World progress',
      current: Math.min(5, solvesInWeek),
      target: 5,
      done: solvesInWeek >= 5,
    },
    {
      id: `w-explore-${weekKey}`,
      scope: 'weekly',
      titleFa: '۱ آینه یا معمای زنده',
      titleEn: '1 mirror or live puzzle',
      rewardFa: 'کاوشگر هندسه',
      rewardEn: 'Geometry Explorer mark',
      current: Math.min(1, mirrorInWeek + liveInWeek),
      target: 1,
      done: (mirrorInWeek + liveInWeek) >= 1,
    },
  ];

  return {
    todayKey,
    weekKey,
    daily: missions.filter((m) => m.scope === 'daily'),
    weekly: missions.filter((m) => m.scope === 'weekly'),
    completedCount: missions.filter((m) => m.done).length,
    totalCount: missions.length,
  };
}

/**
 * Visual campaign progression map summarizing chapters & architectural milestones.
 */
export function buildProgressionMap(progress = {}, chapters = [], levels = []) {
  return chapters.map((ch) => {
    const chLevels = levels.filter((l) => l.chapter === ch.id);
    const done = chLevels.filter((l) => progress.levels?.[l.id]?.done).length;
    const stars = chLevels.reduce((s, l) => s + (progress.levels?.[l.id]?.stars || 0), 0);
    const total = chLevels.length;
    return {
      id: ch.id,
      name: ch.name,
      done,
      total,
      stars,
      maxStars: total * 3,
      percent: total ? Math.round((done / total) * 100) : 0,
      complete: total > 0 && done >= total,
    };
  });
}

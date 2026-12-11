const ACHIEVEMENTS = [
  { id: 'first-knot', fa: 'نخستین گره', en: 'First Knot', descriptionFa: 'اولین مرحله را کامل کن.', descriptionEn: 'Complete your first level.', test: (s) => s.completedLevels >= 1 },
  { id: 'perfect-knot', fa: 'گره بی‌نقص', en: 'Perfect Knot', descriptionFa: 'یک مرحله را با سه ستاره تمام کن.', descriptionEn: 'Earn three stars on a level.', test: (s) => s.perfectLevels >= 1 },
  { id: 'explorer', fa: 'جست‌وجوگر', en: 'Explorer', descriptionFa: '۱۵ مرحله را کامل کن.', descriptionEn: 'Complete 15 levels.', test: (s) => s.completedLevels >= 15 },
  { id: 'star-collector', fa: 'ستاره‌چین', en: 'Star Collector', descriptionFa: '۳۰ ستاره جمع کن.', descriptionEn: 'Collect 30 stars.', test: (s) => s.totalStars >= 30 },
  { id: 'master', fa: 'استاد گره', en: 'Knot Master', descriptionFa: 'هر ۶۰ مرحله را کامل کن.', descriptionEn: 'Complete all 60 levels.', test: (s) => s.completedLevels >= 60 },
  { id: 'daily-spark', fa: 'جرقهٔ روزانه', en: 'Daily Spark', descriptionFa: 'یک چالش روزانه را حل کن.', descriptionEn: 'Solve a daily challenge.', test: (s) => s.dailyCompleted >= 1 },
  { id: 'week-weaver', fa: 'بافندهٔ هفته', en: 'Week Weaver', descriptionFa: 'هفت روز پیاپی بازی کن.', descriptionEn: 'Keep a seven-day streak.', test: (s) => s.streak >= 7 },
  { id: 'month-weaver', fa: 'بافندهٔ ماه', en: 'Month Weaver', descriptionFa: 'سی روز پیاپی بازی کن.', descriptionEn: 'Keep a 30-day streak.', test: (s) => s.streak >= 30 },
];

function localDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dayNumber(key) {
  const [year, month, day] = key.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86400000);
}

export function getDailyStreak(daily = {}, now = new Date()) {
  const completed = Object.keys(daily).filter((key) => daily[key]?.done).sort();
  if (!completed.length) return 0;

  const today = localDateKey(now);
  const todayNumber = dayNumber(today);
  const latestNumber = dayNumber(completed[completed.length - 1]);
  if (todayNumber - latestNumber > 1 || latestNumber > todayNumber) return 0;

  let streak = 1;
  for (let index = completed.length - 1; index > 0; index--) {
    if (dayNumber(completed[index]) - dayNumber(completed[index - 1]) !== 1) break;
    streak++;
  }
  return streak;
}

export const BONUS_COMPLETION_XP = 50;

export function getExperience(progress = {}) {
  const levels = Object.values(progress.levels || {}).filter((entry) => entry?.done);
  const daily = Object.values(progress.daily || {}).filter((entry) => entry?.done);
  const stars = levels.reduce((sum, entry) => sum + Math.max(0, Number(entry.stars) || 0), 0);
  return levels.length * 10 + stars * 5 + daily.length * 20 + (progress.bonus?.done ? BONUS_COMPLETION_XP : 0);
}

export function getAchievementSummary(progress = {}, now = new Date()) {
  const levels = Object.values(progress.levels || {}).filter((entry) => entry?.done);
  const daily = Object.values(progress.daily || {}).filter((entry) => entry?.done);
  const stats = {
    completedLevels: levels.length,
    totalStars: levels.reduce((sum, entry) => sum + Math.max(0, Number(entry.stars) || 0), 0),
    perfectLevels: levels.filter((entry) => entry.stars >= 3).length,
    dailyCompleted: daily.length,
    streak: getDailyStreak(progress.daily || {}, now),
  };
  const unlocked = ACHIEVEMENTS.filter((achievement) => achievement.test(stats));
  return {
    ...stats,
    xp: getExperience(progress),
    unlocked: unlocked.map((achievement) => achievement.id),
    achievements: ACHIEVEMENTS.map((achievement) => ({
      ...achievement,
      unlocked: unlocked.some((item) => item.id === achievement.id),
    })),
  };
}

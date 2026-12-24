const ACHIEVEMENTS = [
  { id: 'first-knot', fa: 'نخستین گره', en: 'First Knot', descriptionFa: 'اولین مرحله را کامل کن.', descriptionEn: 'Complete your first level.', test: (s) => s.completedLevels >= 1 },
  { id: 'perfect-knot', fa: 'گره بی‌نقص', en: 'Perfect Knot', descriptionFa: 'یک مرحله را با سه ستاره تمام کن.', descriptionEn: 'Earn three stars on a level.', test: (s) => s.perfectLevels >= 1 },
  { id: 'explorer', fa: 'جست‌وجوگر', en: 'Explorer', descriptionFa: '۱۵ مرحله را کامل کن.', descriptionEn: 'Complete 15 levels.', test: (s) => s.completedLevels >= 15 },
  { id: 'star-collector', fa: 'ستاره‌چین', en: 'Star Collector', descriptionFa: '۳۰ ستاره جمع کن.', descriptionEn: 'Collect 30 stars.', test: (s) => s.totalStars >= 30 },
  { id: 'master', fa: 'استاد گره', en: 'Knot Master', descriptionFa: 'هر ۱۸۰ مرحله را کامل کن.', descriptionEn: 'Complete all 180 levels.', test: (s) => s.completedLevels >= 180 },
  { id: 'mirror-lab', fa: 'شاگردِ آینه‌ها', en: 'Mirror Lab Apprentice', descriptionFa: 'فصل ششم را کامل کن.', descriptionEn: 'Complete chapter 6.', test: (s) => s.completedChapters.includes(6) },
  { id: 'eightfold-lab', fa: 'کاوشگرِ هزارتوی هشت‌پر', en: 'Eightfold Labyrinth Explorer', descriptionFa: 'فصل هفتم را کامل کن.', descriptionEn: 'Complete chapter 7.', test: (s) => s.completedChapters.includes(7) },
  { id: 'wave-rider', fa: 'سوارِ موج', en: 'Wave Rider', descriptionFa: '۱۰ مرحله از تالار موج‌ها را کامل کن.', descriptionEn: 'Complete 10 levels from the Hall of Waves.', test: (s) => s.chapterProgress[8] >= 10 },
  { id: 'observatory', fa: 'رصدبان', en: 'Observatory Keeper', descriptionFa: 'فصل نهم را کامل کن.', descriptionEn: 'Complete chapter 9.', test: (s) => s.completedChapters.includes(9) },
  { id: 'throne', fa: 'وارثِ عرش', en: 'Heir to the Throne', descriptionFa: 'اولین مرحلهٔ فصل دهم را فتح کن.', descriptionEn: 'Conquer the first level of chapter 10.', test: (s) => s.chapterProgress[10] >= 1 },
  { id: 'turquoise-garden', fa: 'باغبانِ فیروزه', en: 'Turquoise Gardener', descriptionFa: 'فصل یازدهم را کامل کن.', descriptionEn: 'Complete chapter 11.', test: (s) => s.completedChapters.includes(11) },
  { id: 'isfahan-jewel', fa: 'نگین‌سازِ اصفهان', en: 'Jewel Master', descriptionFa: 'فصل دوازدهم را کامل کن.', descriptionEn: 'Complete chapter 12.', test: (s) => s.completedChapters.includes(12) },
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

const CHAPTER_SIZES = Object.freeze({ 1: 8, 2: 10, 3: 12, 4: 14, 5: 16, 6: 12, 7: 18, 8: 18, 9: 18, 10: 18, 11: 18, 12: 18 });

function chapterOf(id, entry) {
  if (Number.isInteger(entry?.chapter)) return entry.chapter;
  const match = /^c(\d+)-/.exec(String(id));
  return match ? Number(match[1]) : 0;
}

function chapterProgress(levelEntries) {
  const progress = {};
  for (const [id, entry] of levelEntries) {
    if (!entry?.done) continue;
    const chapter = chapterOf(id, entry);
    if (chapter) progress[chapter] = (progress[chapter] || 0) + 1;
  }
  return progress;
}

function completedChapters(progress) {
  return Object.entries(CHAPTER_SIZES)
    .filter(([chapter, size]) => (progress[chapter] || 0) >= size)
    .map(([chapter]) => Number(chapter));
}

export function getExperience(progress = {}) {
  const levelEntries = Object.entries(progress.levels || {});
  const levels = levelEntries.filter(([, entry]) => entry?.done).map(([, entry]) => entry);
  const daily = Object.values(progress.daily || {}).filter((entry) => entry?.done);
  const stars = levels.reduce((sum, entry) => sum + Math.max(0, Number(entry.stars) || 0), 0);
  const frontierBonus = levelEntries.reduce((sum, [id, entry]) => (entry?.done && chapterOf(id, entry) >= 7 ? sum + 5 : sum), 0);
  const byChapter = chapterProgress(levelEntries);
  const chapterBonus = completedChapters(byChapter).filter((chapter) => chapter >= 7).length * 50;
  return levels.length * 10 + stars * 5 + daily.length * 20 + frontierBonus + chapterBonus + (progress.bonus?.done ? BONUS_COMPLETION_XP : 0);
}

export function getAchievementSummary(progress = {}, now = new Date()) {
  const levelEntries = Object.entries(progress.levels || {});
  const levels = levelEntries.filter(([, entry]) => entry?.done).map(([, entry]) => entry);
  const daily = Object.values(progress.daily || {}).filter((entry) => entry?.done);
  const progressByChapter = chapterProgress(levelEntries);
  const stats = {
    completedLevels: levels.length,
    totalStars: levels.reduce((sum, entry) => sum + Math.max(0, Number(entry.stars) || 0), 0),
    perfectLevels: levels.filter((entry) => entry.stars >= 3).length,
    dailyCompleted: daily.length,
    streak: getDailyStreak(progress.daily || {}, now),
    chapterProgress: progressByChapter,
    completedChapters: completedChapters(progressByChapter),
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

const STRINGS = {
  fa: {
    'app.title': 'گره',
    'app.subtitle': 'پازل هندسی ایرانی',
    'app.tagline': 'گره‌ها را ببند تا کاشی‌کاری کامل شود.',
    'lang.name': 'فارسی',
    'lang.other': 'English',

    'menu.play': 'ادامهٔ بازی',
    'menu.play.sub': 'مرحلهٔ بعدی را ادامه بده',
    'menu.levels': 'انتخاب مرحله',
    'menu.levels.sub': '۱۰ فصل و ۱۴۴ مرحله',
    'menu.daily': 'روزنگار',
    'menu.daily.sub': 'هر روز یک گرهِ تازه',
    'menu.sandbox': 'میزِ کار',
    'menu.sandbox.sub': 'آزادانه بکش و بازی کن',
    'menu.achievements': 'دستاوردها',
    'menu.achievements.sub': 'نشان‌ها و امتیاز تجربه',
    'menu.xp': '{xp} امتیاز تجربه',
    'profile.title': 'پروفایل بازیکن',
    'profile.sub': 'سطح، رتبه و پاداش‌ها',
    'adaptive.title': 'تنظیم هوشمند دشواری',
    'adaptive.tier.supportive': 'آسان‌ساز',
    'adaptive.tier.balanced': 'متعادل',
    'adaptive.tier.challenging': 'چالش‌برانگیز',
    'adaptive.basedOn': 'بر اساس {count} مرحلهٔ اخیر',
    'adaptive.collecting': 'برای تنظیم دقیق‌تر، {count} از {required} مرحله ثبت شده',
    'adaptive.explainer': 'مراحل اصلی ثابت می‌مانند؛ راهنمایی و روزنگار با عملکردت تنظیم می‌شوند.',
    'profile.level': 'سطح {level}',
    'profile.nextLevel': '{xp} XP تا سطح بعد',
    'profile.completed': '{count} مرحله',
    'profile.stars': '{count} ستاره',
    'profile.rewards': 'پاداش‌های قابل آزادسازی',
    'profile.unlocked': 'آزاد شده',
    'profile.locked': 'قفل‌شده',
    'profile.lockedAt': 'نیازمند {xp} XP',
    'profile.equip': 'انتخاب',
    'profile.equipped': 'فعال',
    'profile.noBadge': 'بدون نشان',
    'profile.removeOrnament': 'حذف تزئین',
    'profile.removeBadge': 'حذف نشان',
    'profile.bonusPending': 'با رسیدن به ۵۰۰ XP آزاد می‌شود',
    'bonus.play': 'شروع معما',
    'bonus.playAgain': 'بازی دوباره',
    'bonus.ready': 'آزاد شده · آمادهٔ بازی',
    'bonus.completed': 'حل شده · ۵۰ XP دریافت شده',
    'bonus.winTitle': 'گره راز گشوده شد',
    'bonus.winSub': 'معمای پنهان را حل کردی و ۵۰ امتیاز تجربه گرفتی.',
    'bonus.backProfile': 'بازگشت به پروفایل',
    'toast.bonusLocked': 'برای گره راز به ۵۰۰ XP نیاز داری.',
    'achievements.title': 'تالار افتخار',
    'achievements.progress': '{done} از {total} نشان',
    'achievements.locked': 'هنوز باز نشده',
    'achievements.unlocked': 'دریافت‌شده',
    'achievements.streak': 'زنجیرهٔ فعال',
    'menu.progress': '{done} از {total} مرحله',
    'menu.statLevels': '{done} از {total}',
    'menu.statStars': '{stars} ستاره',
    'menu.statStreak': '{days} روز پیاپی',
    'game.colours': '{n} رنگ',
    'menu.stars': '{stars} ستاره',
    'menu.streak': '{days} روز پیاپی',

    'levels.title': 'انتخاب مرحله',
    'levels.locked': 'مرحلهٔ بعدی با تکمیل این مرحله باز می‌شود.',

    'game.moves': 'حرکت',
    'game.time': 'زمان',
    'game.best': 'بهترین',

    'action.language': 'زبان',
    'action.theme': 'پوسته',
    'action.sound': 'صدا',
    'action.help': 'راهنما',
    'action.settings': 'تنظیمات',
    'action.about': 'درباره',
    'action.undo': 'بازگشت',
    'action.redo': 'جلو رفتن',
    'action.hint': 'راهنما',
    'action.knowledge': 'کمک دانشی',
    'action.reset': 'تکرار',

    'about.title': 'دربارهٔ گره',
    'about.description': 'گره یک بازی پازل هندسی با الهام از هنر گره‌چینی و کاشی‌کاری ایرانی است. مسیرها را کامل کن و نقش‌ها را به هم پیوند بده.',
    'about.version': 'نسخهٔ {version}',
    'about.creator': 'سازندهٔ بازی',
    'about.github': 'github.com/mehditofighi73',
    'about.project': 'github.com/mehditofighi73/gereh-android',
    'about.update': 'بررسی و نصب بروزرسانی',
    'about.updateChecking': 'در حال بررسی آخرین نسخه...',
    'about.updateCurrent': 'بازی آخرین نسخه را دارد.',
    'about.updateFound': 'نسخهٔ {version} پیدا شد؛ دانلود آغاز می‌شود.',
    'about.updateProgress': 'در حال دانلود بروزرسانی: {progress}٪',
    'about.updateInstalling': 'دانلود کامل شد؛ در حال باز کردن نصب‌کنندهٔ اندروید...',
    'about.updatePermission': 'برای نصب، اجازهٔ نصب برنامه از این منبع را فعال کن و دوباره بروزرسانی را بزن.',
    'about.updateDownloadFailed': 'دانلود ناموفق بود (کد {reason}).',
    'about.updateTimeout': 'دانلود بیش از حد طول کشید. اتصال اینترنت را بررسی و دوباره تلاش کن.',
    'about.updateFailed': 'بررسی یا نصب بروزرسانی ناموفق بود.',

    'win.title': 'کاشی‌کاری کامل شد',
    'win.sub': 'گره‌ها بسته شدند.',
    'win.time': 'زمان',
    'win.moves': 'حرکت',
    'win.best': 'رکورد',
    'win.next': 'مرحلهٔ بعد',
    'win.retry': 'دوباره',
    'win.levels': 'مرحله‌ها',
    'win.newbest': 'رکورد تازه!',
    'win.xpEarned': 'امتیاز تجربه',
    'win.levelUp': 'تبریک! به سطح {level} رسیدی.',
    'win.rewardUnlocked': 'پاداش تازه آزاد شد',
    'win.last': 'آخرین مرحلهٔ این فصل بود.',

    'help.title': 'راهنمای بازی',
    'help.p1': 'روی هر گره (دایرهٔ رنگی) بکش و تا گرهٔ هم‌رنگ دیگر ادامه بده تا خط بسته شود.',
    'help.p2': 'همهٔ خانه‌های کاشی باید پر شوند؛ هیچ خطی نباید از روی خط دیگر رد شود.',
    'help.p3': 'حفره‌های گچی خالی می‌مانند و کاشی‌های زرین از قبل چیده شده‌اند.',
    'help.p4': 'با کشیدن روی خط خودت می‌توانی آن را کوتاه کنی. دکمهٔ ↶ یک قدم برمی‌گردد.',
    'help.keyboard': 'کلیدها: Z برگشت، R از نو، H راهنمایی، Esc بازگشت.',

    'settings.title': 'تنظیمات',
    'settings.language': 'زبان',
    'settings.theme': 'پوسته',
    'settings.sound': 'صدا',
    'settings.haptics': 'بازخورد لرزشی',
    'settings.symbols': 'نماد روی نقطه‌ها',
    'settings.backup': 'پشتیبان پیشرفت',
    'settings.export': 'دریافت نسخه',
    'settings.import': 'بازیابی نسخه',
    'settings.reset': 'پاک کردن پیشرفت',
    'settings.resetConfirm': 'همهٔ پیشرفت پاک شود؟ این کار برگشت‌پذیر نیست.',
    'settings.yes': 'بله، پاک کن',
    'settings.no': 'نه',
    'settings.dark': 'شب',
    'settings.light': 'روز',
    'settings.on': 'روشن',
    'settings.off': 'خاموش',
    'settings.close': 'بستن',

    'daily.title': 'روزنگار',
    'daily.sub': 'گرهِ امروز',
    'daily.done': 'امروز حل شد — برگرد و ببین!',
    'daily.streak': 'زنجیرهٔ روزها',

    'sandbox.title': 'میزِ کار',
    'sandbox.sub': 'اینجا برد و باخت نیست — فقط تمرین کن.',
    'sandbox.new': 'میزِ تازه',

    'knowledge.title': 'کمک دانشی',
    'knowledge.subtitle': 'با پاسخ به یک سؤال اطلاعات عمومی، بخشی از این گره را باز کن.',
    'knowledge.categories': 'دسته‌های پرسش',
    'knowledge.progress': '{used} از {total} سؤال',
    'knowledge.complete': 'تکمیل‌شده',
    'knowledge.timer': 'زمان باقی‌مانده',
    'knowledge.question': 'پرسش',
    'knowledge.correct': 'آفرین! پاسخ درست است.',
    'knowledge.incorrect': 'پاسخ درست نبود.',
    'knowledge.timeout': 'زمان پاسخ‌گویی تمام شد.',
    'knowledge.answer': 'پاسخ درست:',
    'knowledge.next': 'سؤال بعدی',
    'knowledge.categoriesBack': 'بازگشت به دسته‌ها',
    'knowledge.empty': 'همهٔ سؤال‌های این دسته استفاده شده‌اند.',
    'knowledge.blocked': 'برای دریافت کمک، ابتدا مسیرهای ناسازگار را اصلاح کن.',
    'knowledge.used': 'کمک دانشی این مرحله قبلاً استفاده شده است.',

    'toast.hint': 'یک خانه از راه درست نشان داده شد.',
    'toast.knowledgeSuccess': 'کمک دانشی انجام شد؛ {count} گره کامل شد.',
    'toast.knowledgeUnavailable': 'کمک دانشی فقط در مراحل فصل‌های اصلی فعال است.',
    'toast.locked': 'این خط بسته شده است.',
    'toast.wall': 'این خانه حفرهٔ گچی است.',
    'toast.foreign': 'از روی گرهٔ رنگ دیگر نمی‌شود گذشت.',
    'toast.start': 'از یکی از گره‌ها شروع کن.',
    'toast.generatorFailed': 'ساخت صفحهٔ تازه ممکن نشد؛ دوباره تلاش کن.',
    'toast.full': 'همهٔ خانه‌ها پر شد — گره‌ها را ببند!',
    'toast.backupExported': 'نسخهٔ پشتیبان آماده شد.',
    'toast.backupFailed': 'ساختن نسخهٔ پشتیبان ناموفق بود.',
    'toast.hintConflict': 'خطِ نشان‌داده‌شده جلوی حل شدن را می‌گیرد؛ آن را دوباره بکش.',
    'toast.backupImported': 'پیشرفت بازی بازیابی شد.',
    'toast.backupInvalid': 'فایل پشتیبان معتبر نیست.',
  },
  en: {
    'app.title': 'Gereh',
    'app.subtitle': 'A Persian geometric puzzle',
    'app.tagline': 'Close the knots until the tilework is complete.',
    'lang.name': 'English',
    'lang.other': 'فارسی',

    'menu.play': 'Continue',
    'menu.play.sub': 'Jump into the next level',
    'menu.levels': 'Levels',
    'menu.levels.sub': '10 chapters, 144 levels',
    'menu.daily': 'Daily knot',
    'menu.daily.sub': 'One fresh board every day',
    'menu.sandbox': 'Workbench',
    'menu.sandbox.sub': 'Draw freely, no pressure',
    'menu.achievements': 'Achievements',
    'menu.achievements.sub': 'Badges and experience points',
    'menu.xp': '{xp} XP',
    'profile.title': 'Player profile',
    'profile.sub': 'Level, rank and rewards',
    'adaptive.title': 'Adaptive difficulty',
    'adaptive.tier.supportive': 'Supportive',
    'adaptive.tier.balanced': 'Balanced',
    'adaptive.tier.challenging': 'Challenging',
    'adaptive.basedOn': 'Based on your last {count} completed levels',
    'adaptive.collecting': 'Recording {count} of {required} levels before adapting',
    'adaptive.explainer': 'Campaign boards stay unchanged; hints and daily puzzles adapt to your play.',
    'profile.level': 'Level {level}',
    'profile.nextLevel': '{xp} XP to next level',
    'profile.completed': '{count} levels',
    'profile.stars': '{count} stars',
    'profile.rewards': 'Unlockable rewards',
    'profile.unlocked': 'Unlocked',
    'profile.locked': 'Locked',
    'profile.lockedAt': 'Requires {xp} XP',
    'profile.equip': 'Equip',
    'profile.equipped': 'Equipped',
    'profile.noBadge': 'No badge equipped',
    'profile.removeOrnament': 'Remove ornament',
    'profile.removeBadge': 'Remove badge',
    'profile.bonusPending': 'Unlocks at 500 XP',
    'bonus.play': 'Play puzzle',
    'bonus.playAgain': 'Play again',
    'bonus.ready': 'Unlocked · Ready to play',
    'bonus.completed': 'Solved · 50 XP awarded',
    'bonus.winTitle': 'The Hidden Knot is solved',
    'bonus.winSub': 'You solved the secret puzzle and earned 50 experience points.',
    'bonus.backProfile': 'Back to profile',
    'toast.bonusLocked': 'You need 500 XP to unlock the Hidden Knot.',
    'achievements.title': 'Hall of Fame',
    'achievements.progress': '{done} of {total} badges',
    'achievements.locked': 'Not unlocked yet',
    'achievements.unlocked': 'Unlocked',
    'achievements.streak': 'Active streak',
    'menu.progress': '{done} of {total} levels',
    'menu.statLevels': '{done} of {total}',
    'menu.statStars': '{stars} stars',
    'menu.statStreak': '{days} day streak',
    'game.colours': '{n} colours',
    'menu.stars': '{stars} stars',
    'menu.streak': '{days} day streak',

    'levels.title': 'Choose a level',
    'levels.locked': 'Finish this level to unlock the next one.',

    'game.moves': 'moves',
    'game.time': 'time',
    'game.best': 'best',

    'action.language': 'Language',
    'action.theme': 'Theme',
    'action.sound': 'Sound',
    'action.help': 'Help',
    'action.settings': 'Settings',
    'action.about': 'About',
    'action.undo': 'Undo',
    'action.redo': 'Redo',
    'action.hint': 'Hint',
    'action.knowledge': 'Knowledge help',
    'action.reset': 'Restart',

    'about.title': 'About Gereh',
    'about.description': 'Gereh is a geometric puzzle inspired by Persian girih patterns and traditional tilework. Complete the paths and bring each design together.',
    'about.version': 'Version {version}',
    'about.creator': 'Game creator',
    'about.github': 'github.com/mehditofighi73',
    'about.project': 'github.com/mehditofighi73/gereh-android',
    'about.update': 'Check for and install updates',
    'about.updateChecking': 'Checking for the latest release...',
    'about.updateCurrent': 'The game is already up to date.',
    'about.updateFound': 'Version {version} found; starting download.',
    'about.updateProgress': 'Downloading update: {progress}%',
    'about.updateInstalling': 'Download complete; opening Android installer...',
    'about.updatePermission': 'Allow installs from this source in Android settings, then tap Update again.',
    'about.updateDownloadFailed': 'Download failed (code {reason}).',
    'about.updateTimeout': 'The download took too long. Check your connection and try again.',
    'about.updateFailed': 'Could not check for or install the update.',

    'win.title': 'Tilework complete',
    'win.sub': 'Every knot is closed.',
    'win.time': 'Time',
    'win.moves': 'Moves',
    'win.best': 'Best',
    'win.next': 'Next level',
    'win.retry': 'Again',
    'win.levels': 'Levels',
    'win.newbest': 'New record!',
    'win.xpEarned': 'experience earned',
    'win.levelUp': 'Level up! You reached level {level}.',
    'win.rewardUnlocked': 'New reward unlocked',
    'win.last': 'That was the last level of this chapter.',

    'help.title': 'How to play',
    'help.p1': 'Drag from any coloured knot to its twin — the line closes when they meet.',
    'help.p2': 'Every tile has to be filled, and no line may run over another.',
    'help.p3': 'Carved recesses stay empty; gilded inlays are already laid for you.',
    'help.p4': 'Drag back over your own line to shorten it. ↶ undoes one step.',
    'help.keyboard': 'Keys: Z undo, R reset, H hint, Esc back.',

    'settings.title': 'Settings',
    'settings.language': 'Language',
    'settings.theme': 'Theme',
    'settings.sound': 'Sound',
    'settings.haptics': 'Haptic feedback',
    'settings.symbols': 'Symbols on dots',
    'settings.backup': 'Progress backup',
    'settings.export': 'Export',
    'settings.import': 'Import',
    'settings.reset': 'Clear progress',
    'settings.resetConfirm': 'Erase all progress? This cannot be undone.',
    'settings.yes': 'Yes, clear it',
    'settings.no': 'No',
    'settings.dark': 'Night',
    'settings.light': 'Day',
    'settings.on': 'On',
    'settings.off': 'Off',
    'settings.close': 'Close',

    'daily.title': 'Daily knot',
    'daily.sub': "Today's board",
    'daily.done': 'Solved today — come back tomorrow!',
    'daily.streak': 'Day streak',

    'sandbox.title': 'Workbench',
    'sandbox.sub': 'No win or lose here — just practice.',
    'sandbox.new': 'Fresh board',

    'knowledge.title': 'Knowledge help',
    'knowledge.subtitle': 'Answer a general-knowledge question to complete part of this knot.',
    'knowledge.categories': 'Question categories',
    'knowledge.progress': '{used} of {total} questions',
    'knowledge.complete': 'Completed',
    'knowledge.timer': 'Time remaining',
    'knowledge.question': 'Question',
    'knowledge.correct': 'Well done! That is correct.',
    'knowledge.incorrect': 'That answer is incorrect.',
    'knowledge.timeout': 'Time is up.',
    'knowledge.answer': 'Correct answer:',
    'knowledge.next': 'Next question',
    'knowledge.categoriesBack': 'Back to categories',
    'knowledge.empty': 'All questions in this category have been used.',
    'knowledge.blocked': 'Fix the conflicting paths before requesting help.',
    'knowledge.used': 'Knowledge help has already been used on this level.',

    'toast.hint': 'One tile of the solution is revealed.',
    'toast.knowledgeSuccess': 'Knowledge help completed {count} knot(s).',
    'toast.knowledgeUnavailable': 'Knowledge help is available in campaign chapters only.',
    'toast.locked': 'That line is already closed.',
    'toast.wall': 'That tile is a carved recess.',
    'toast.foreign': "You cannot cross another colour's knot.",
    'toast.start': 'Start from one of the knots.',
    'toast.generatorFailed': 'Could not create a fresh board. Please try again.',
    'toast.full': 'Every tile is filled — close the knots!',
    'toast.backupExported': 'Backup file is ready.',
    'toast.backupFailed': 'Could not create the backup file.',
    'toast.hintConflict': 'The outlined line blocks the solution — redraw it.',
    'toast.backupImported': 'Your progress has been restored.',
    'toast.backupInvalid': 'This backup file is not valid.',
  },
};

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function createI18n(store) {
  let lang = store.getSetting('lang', 'fa');

  function t(key, vars) {
    const isData = vars && typeof vars === 'object' && ('fa' in vars || 'en' in vars);
    let value = STRINGS[lang][key] ?? STRINGS.fa[key];
    if (value === undefined) {
      if (isData) value = vars[lang] ?? vars.fa ?? vars.en ?? key;
      else value = key;
    }
    if (vars && !isData) {
      for (const [k, v] of Object.entries(vars)) {
        value = value.replace(new RegExp('\\{' + k + '\\}', 'g'), v);
      }
    }
    return value;
  }

  function num(n) {
    const s = String(n);
    if (lang !== 'fa') return s;
    return s.replace(/[0-9]/g, (d) => PERSIAN_DIGITS[Number(d)]);
  }

  function setLang(next) {
    lang = next === 'en' ? 'en' : 'fa';
    store.setSetting('lang', lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
    apply();
  }

  function apply(root = document) {
    root.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    root.querySelectorAll('[data-i18n-title]').forEach((el) => {
      el.title = t(el.dataset.i18nTitle);
    });
    root.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
      el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel));
    });
    const label = document.getElementById('lang-label');
    if (label) label.textContent = lang === 'fa' ? 'EN' : 'فا';
  }

  setLang(lang);

  return {
    t,
    num,
    setLang,
    apply,
    get lang() {
      return lang;
    },
    toggle() {
      setLang(lang === 'fa' ? 'en' : 'fa');
    },
  };
}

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
    'menu.levels.sub': '۵ فصل و ۶۰ مرحله',
    'menu.daily': 'روزنگار',
    'menu.daily.sub': 'هر روز یک گرهِ تازه',
    'menu.sandbox': 'میزِ کار',
    'menu.sandbox.sub': 'آزادانه بکش و بازی کن',
    'menu.studio': 'استودیوی گره',
    'menu.studio.sub': 'بساز، بازی کن، به اشتراک بگذار',
    'studio.title': 'استودیوی گره',
    'studio.subtitle': 'از دل هندسه، یک معمای تازه بساز.',
    'studio.size': 'اندازهٔ صفحه',
    'studio.board4': '۴ × ۴',
    'studio.board5': '۵ × ۵',
    'studio.board6': '۶ × ۶',
    'studio.board7': '۷ × ۷',
    'studio.board8': '۸ × ۸',
    'studio.colors': 'تعداد رنگ‌ها',
    'studio.walls': 'الگوی مانع',
    'studio.wallHelp': 'خانه‌ها را لمس کن تا مانع بسازی؛ حاشیه باز می‌ماند و توازن خانه‌های روشن و تیره باید حفظ شود.',
    'studio.summary': '{size} · {colors} رنگ · {walls} مانع',
    'studio.backToStudio': 'بازگشت به استودیو',
    'studio.backToMenu': 'بازگشت به منو',
    'studio.saveError': 'ذخیرهٔ معما ممکن نشد.',
    'studio.removeError': 'حذف معما ممکن نشد؛ فضای ذخیره‌سازی در دسترس نیست.',
    'studio.wallCount': '{count} مانع',
    'studio.undoWalls': 'برگشت تغییر مانع‌ها',
    'studio.wallGrid': 'چیدمان موانع',
    'studio.redoWalls': 'انجام دوباره تغییر مانع‌ها',
    'studio.tooManyWalls': 'تعداد موانع بیش از حد است.',
    'studio.wall.none': 'بدون مانع',
    'studio.wall.cross': 'صلیبی',
    'studio.wall.corners': 'گوشه‌ها',
    'studio.wall.diamond': 'لوزی',
    'studio.wall.scatter': 'پراکنده',
    'studio.generate': 'ساخت معما',
    'studio.play': 'شروع بازی',
    'studio.save': 'ذخیره روی دستگاه',
    'studio.copy': 'کپی کد',
    'studio.share': 'اشتراک‌گذاری',
    'studio.shared': 'کد برای اشتراک‌گذاری آماده شد.',
    'studio.codeLabel': 'کد اشتراک‌گذاری',
    'studio.importTitle': 'ورود کد معما',
    'studio.importPlaceholder': 'کد G1 را اینجا وارد کن…',
    'studio.import': 'باز کردن معما',
    'studio.saved': 'معماهای ذخیره‌شده',
    'studio.noSaved': 'هنوز معمایی ذخیره نکرده‌ای.',
    'studio.generated': 'معما آماده شد.',
    'studio.savedOk': 'معما روی دستگاه ذخیره شد.',
    'studio.copied': 'کد آمادهٔ کپی است.',
    'studio.invalid': 'کد معما معتبر نیست.',
    'studio.generateError': 'ساخت معما ممکن نشد.',
    'studio.playSaved': 'بازی',
    'studio.removeSaved': 'حذف',
    'menu.achievements': 'دستاوردها',
    'menu.achievements.sub': 'نشان‌ها و امتیاز تجربه',
    'menu.xp': '{xp} امتیاز تجربه',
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
    'action.undo': 'برگشت',
    'action.redo': 'انجام دوباره',
    'action.hint': 'راهنمایی',
    'action.reset': 'از نو',

    'win.title': 'کاشی‌کاری کامل شد',
    'win.sub': 'گره‌ها بسته شدند.',
    'win.time': 'زمان',
    'win.moves': 'حرکت',
    'win.best': 'رکورد',
    'win.next': 'مرحلهٔ بعد',
    'win.retry': 'دوباره',
    'win.levels': 'مرحله‌ها',
    'win.newbest': 'رکورد تازه!',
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

    'toast.hint': 'یک خانه از راه درست نشان داده شد.',
    'toast.locked': 'این خط بسته شده است.',
    'toast.wall': 'این خانه حفرهٔ گچی است.',
    'toast.foreign': 'از روی گرهٔ رنگ دیگر نمی‌شود گذشت.',
    'toast.start': 'از یکی از گره‌ها شروع کن.',
    'toast.full': 'همهٔ خانه‌ها پر شد — گره‌ها را ببند!',
    'toast.backupExported': 'نسخهٔ پشتیبان آماده شد.',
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
    'menu.levels.sub': '5 chapters, 60 levels',
    'menu.daily': 'Daily knot',
    'menu.daily.sub': 'One fresh board every day',
    'menu.sandbox': 'Workbench',
    'menu.sandbox.sub': 'Draw freely, no pressure',
    'menu.studio': 'Gereh Studio',
    'menu.studio.sub': 'Create, play, and share',
    'studio.title': 'Gereh Studio',
    'studio.subtitle': 'Shape a fresh puzzle from geometry.',
    'studio.size': 'Board size',
    'studio.board4': '4 × 4',
    'studio.board5': '5 × 5',
    'studio.board6': '6 × 6',
    'studio.board7': '7 × 7',
    'studio.board8': '8 × 8',
    'studio.colors': 'Number of colours',
    'studio.walls': 'Obstacle pattern',
    'studio.wallHelp': 'Tap cells to add obstacles. Keep the frame open and preserve the balance of light and dark cells.',
    'studio.summary': '{size} · {colors} colours · {walls} obstacles',
    'studio.backToStudio': 'Back to Studio',
    'studio.backToMenu': 'Back to menu',
    'studio.saveError': 'Could not save this puzzle.',
    'studio.removeError': 'Could not remove the puzzle because local storage is unavailable.',
    'studio.wallCount': '{count} obstacles',
    'studio.undoWalls': 'Undo obstacle edit',
    'studio.wallGrid': 'Obstacle layout',
    'studio.redoWalls': 'Redo obstacle edit',
    'studio.tooManyWalls': 'Too many obstacles for this board.',
    'studio.wall.none': 'No obstacles',
    'studio.wall.cross': 'Cross',
    'studio.wall.corners': 'Corners',
    'studio.wall.diamond': 'Diamond',
    'studio.wall.scatter': 'Scattered',
    'studio.generate': 'Generate puzzle',
    'studio.play': 'Play puzzle',
    'studio.save': 'Save on device',
    'studio.copy': 'Copy code',
    'studio.share': 'Share',
    'studio.shared': 'Puzzle code shared.',
    'studio.codeLabel': 'Share code',
    'studio.importTitle': 'Import a puzzle code',
    'studio.importPlaceholder': 'Paste a G1 code here…',
    'studio.import': 'Open puzzle',
    'studio.saved': 'Saved puzzles',
    'studio.noSaved': 'No saved puzzles yet.',
    'studio.generated': 'Puzzle is ready.',
    'studio.savedOk': 'Puzzle saved on this device.',
    'studio.copied': 'Code is ready to copy.',
    'studio.invalid': 'This puzzle code is not valid.',
    'studio.generateError': 'Could not generate a puzzle.',
    'studio.playSaved': 'Play',
    'studio.removeSaved': 'Remove',
    'menu.achievements': 'Achievements',
    'menu.achievements.sub': 'Badges and experience points',
    'menu.xp': '{xp} XP',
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
    'action.undo': 'Undo',
    'action.redo': 'Redo',
    'action.hint': 'Hint',
    'action.reset': 'Reset',

    'win.title': 'Tilework complete',
    'win.sub': 'Every knot is closed.',
    'win.time': 'Time',
    'win.moves': 'Moves',
    'win.best': 'Best',
    'win.next': 'Next level',
    'win.retry': 'Again',
    'win.levels': 'Levels',
    'win.newbest': 'New record!',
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

    'toast.hint': 'One tile of the solution is revealed.',
    'toast.locked': 'That line is already closed.',
    'toast.wall': 'That tile is a carved recess.',
    'toast.foreign': "You cannot cross another colour's knot.",
    'toast.start': 'Start from one of the knots.',
    'toast.full': 'Every tile is filled — close the knots!',
    'toast.backupExported': 'Backup file is ready.',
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
    root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      el.placeholder = t(el.dataset.i18nPlaceholder);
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

// Collectible Persian architectural tilework medallions unlocked as chapters are completed.
export const GALLERY_TILES = Object.freeze([
  { chapter: 1, points: 6, c0: '#2fb8a6', c1: '#e0a13c', cityFa: 'کاشان', cityEn: 'Kashan', titleFa: 'شش‌پرِ خانهٔ بروجردی', titleEn: 'Borujerdi Six-Point Star', noteFa: 'آغاز تقارن در گچ‌بری و پنجره‌های ارسی خانه‌های تاریخی کاشان.', noteEn: 'The quiet birth of symmetry in Kashan’s carved plasterwork and stained glass.' },
  { chapter: 2, points: 8, c0: '#3f6fd8', c1: '#2fb8a6', cityFa: 'اصفهان', cityEn: 'Isfahan', titleFa: 'هشت‌پرِ لاجوردی شیخ‌لطف‌الله', titleEn: 'Sheikh Lotfollah Octagram', noteFa: 'ترکیب لاجورد و فیروزه با گردش نور در گنبد مسجد شیخ لطف‌الله.', noteEn: 'Lapis and turquoise interwoven to catch shifting daylight beneath the dome.' },
  { chapter: 3, points: 8, c0: '#e0662f', c1: '#e8b23c', cityFa: 'یزد', cityEn: 'Yazd', titleFa: 'آجرچینیِ خشتی امیرچخماق', titleEn: 'Amir Chakhmaq Brickwork', noteFa: 'حفره‌های سایه‌ساز در دل آجرهای گرم کویر یزد.', noteEn: 'Recessed shadow-catching cavities carved into warm desert brickwork.' },
  { chapter: 4, points: 10, c0: '#c8384f', c1: '#e8b23c', cityFa: 'شیراز', cityEn: 'Shiraz', titleFa: 'شمسهٔ ده‌پر نصیرالملک', titleEn: 'Nasir al-Mulk Ten-Fold Sun', noteFa: 'رقص رنگ‌های اناری و طلایی هنگام طلوع آفتاب.', noteEn: 'A burst of pomegranate crimson and gold awakened by the morning sun.' },
  { chapter: 5, points: 12, c0: '#59b56f', c1: '#e0a13c', cityFa: 'تبریز', cityEn: 'Tabriz', titleFa: 'کبودِ دوازده‌پر تبریز', titleEn: 'Tabriz Twelve-Point Vault', noteFa: 'کاشی‌های معرق با پیچیدگی هندسی کم‌نظیر در معماری تبریز.', noteEn: 'Intricate moarraq tile mosaics celebrating twelve-fold geometric mastery.' },
  { chapter: 6, points: 10, c0: '#9b6ede', c1: '#4fa8d8', cityFa: 'نیشابور', cityEn: 'Neyshabur', titleFa: 'آینهٔ فیروزهٔ نیشابور', titleEn: 'Neyshabur Mirror Mosaic', noteFa: 'انعکاس‌های متقارن الهام‌گرفته از سفال و فیروزهٔ خراسان.', noteEn: 'Mirrored reflections inspired by Khorasan’s turquoise veins and ceramics.' },
  { chapter: 7, points: 8, c0: '#f15bb5', c1: '#9b5de5', cityFa: 'سمرقند', cityEn: 'Samarkand', titleFa: 'هزارتوی ریگستان', titleEn: 'Registan Labyrinth', noteFa: 'توالی گذرگاه‌های تودرتو بر ایوان‌های باشکوه جادهٔ ابریشم.', noteEn: 'Interlocking portals framing the monumental iwans of the Silk Road.' },
  { chapter: 8, points: 12, c0: '#00b4d8', c1: '#0077b6', cityFa: 'بم', cityEn: 'Bam', titleFa: 'موجِ قنات و بادگیر', titleEn: 'Qanat Wave Lattice', noteFa: 'ریتم موج‌دار آب و سایه در ساختار کویری ارگ.', noteEn: 'Rhythmic ripples of water channels and wind-catcher shadows.' },
  { chapter: 9, points: 16, c0: '#4361ee', c1: '#f4a261', cityFa: 'مراغه', cityEn: 'Maragheh', titleFa: 'اسطرلابِ رصدخانهٔ مراغه', titleEn: 'Maragheh Astrolabe Rose', noteFa: 'شانزده‌پر ستاره‌ای با الهام از ابزارهای نجومی ایران کهن.', noteEn: 'A sixteen-point celestial rosette echoing medieval Persian astrolabes.' },
  { chapter: 10, points: 12, c0: '#f4a261', c1: '#c8384f', cityFa: 'اردبیل', cityEn: 'Ardabil', titleFa: 'ترنجِ قالی اردبیل', titleEn: 'Ardabil Carpet Medallion', noteFa: 'شمسهٔ مرکزی شاهکار بافت ایران که نظم و شکوه را در یک قاب جمع می‌کند.', noteEn: 'The crowning central medallion uniting woven geometry and royal balance.' },
  { chapter: 11, points: 10, c0: '#2fb8a6', c1: '#59b56f', cityFa: 'کرمان', cityEn: 'Kerman', titleFa: 'باغِ فیروزهٔ شازده', titleEn: 'Shazdeh Turquoise Court', noteFa: 'ترکیب حوض‌های فیروزه‌ای و سایه‌سار درختان در دل کویر.', noteEn: 'Emerald canopies mirrored across turquoise reflecting pools in the desert.' },
  { chapter: 12, points: 16, c0: '#1d4ed8', c1: '#e0a13c', cityFa: 'اصفهان', cityEn: 'Isfahan', titleFa: 'نگینِ میدان نقش‌جهان', titleEn: 'Naqsh-e Jahan Jewel', noteFa: 'اوجِ هم‌نشینی لاجورد و زر؛ تاجِ کلکسیون گره‌چینی ایرانی.', noteEn: 'The summit of lapis and gold — crowning jewel of the entire girih collection.' },
]);

export function medallionSvg(tile, locked = false) {
  const { points, c0, c1 } = tile;
  const cx = 50;
  const cy = 50;
  const outer = [];
  const inner = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const ro = i % 2 === 0 ? 44 : 24;
    const ri = i % 2 === 0 ? 29 : 14;
    outer.push(`${(cx + Math.cos(a) * ro).toFixed(1)},${(cy + Math.sin(a) * ro).toFixed(1)}`);
    inner.push(`${(cx + Math.cos(a + Math.PI / points) * ri).toFixed(1)},${(cy + Math.sin(a + Math.PI / points) * ri).toFixed(1)}`);
  }
  const stroke = locked ? 'rgba(180,190,210,0.35)' : c1;
  const fillA = locked ? 'rgba(255,255,255,0.03)' : c0;
  const fillB = locked ? 'rgba(255,255,255,0.05)' : c1;
  return `<svg viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="50" r="46" fill="none" stroke="${stroke}" stroke-width="1" opacity="0.45"/>
    <polygon points="${outer.join(' ')}" fill="${fillA}" fill-opacity="${locked ? 1 : 0.28}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round"/>
    <polygon points="${inner.join(' ')}" fill="${fillB}" fill-opacity="${locked ? 1 : 0.34}" stroke="${stroke}" stroke-width="1.2" stroke-linejoin="round"/>
    <circle cx="50" cy="50" r="7" fill="${stroke}" opacity="${locked ? 0.35 : 0.92}"/>
  </svg>`;
}

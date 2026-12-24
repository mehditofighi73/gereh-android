// Infinite Persian Knotwork ("جهان گره‌های من") core geometry, layout & progression engine.
// Pure module — zero DOM dependencies so it stays fast, deterministic, and fully unit-testable.

export const KNOTWORK_PALETTES = Object.freeze([
  {
    id: 'turquoise',
    fa: 'فیروزه‌ای',
    en: 'Turquoise',
    bg0: '#071b24',
    bg1: '#0d3140',
    tile: '#103b4d',
    primary: '#2fb8a6',
    secondary: '#6ae3d0',
    accent: '#e0a13c',
    ink: '#eaf7f5',
  },
  {
    id: 'lapis',
    fa: 'لاجوردی',
    en: 'Lapis',
    bg0: '#061126',
    bg1: '#0e244c',
    tile: '#133063',
    primary: '#3f6fd8',
    secondary: '#7ba3ff',
    accent: '#e8b954',
    ink: '#ebf1fc',
  },
  {
    id: 'gold',
    fa: 'طلایی',
    en: 'Gilded Gold',
    bg0: '#161108',
    bg1: '#281e0d',
    tile: '#332712',
    primary: '#d49a38',
    secondary: '#f2cd78',
    accent: '#2fb8a6',
    ink: '#fbf3e0',
  },
  {
    id: 'terracotta',
    fa: 'آجری',
    en: 'Terracotta',
    bg0: '#1c0f0a',
    bg1: '#311a12',
    tile: '#3f2318',
    primary: '#d4633b',
    secondary: '#f09c6d',
    accent: '#e8c068',
    ink: '#faece4',
  },
  {
    id: 'emerald',
    fa: 'کاشی سبز',
    en: 'Tile Emerald',
    bg0: '#071a14',
    bg1: '#0e3026',
    tile: '#144033',
    primary: '#3fae78',
    secondary: '#7cd9ab',
    accent: '#e0a13c',
    ink: '#e7f7ef',
  },
  {
    id: 'obsidian',
    fa: 'شب‌رنگ لاجورد',
    en: 'Night Glaze',
    bg0: '#0b0a14',
    bg1: '#18162b',
    tile: '#211e38',
    primary: '#8a72d6',
    secondary: '#c4b4f5',
    accent: '#e6b85c',
    ink: '#f1eefb',
  },
]);

export const KNOTWORK_BACKGROUNDS = Object.freeze([
  { id: 'deep', fa: 'شب‌رنگ', en: 'Deep Glaze' },
  { id: 'parchment', fa: 'کاغذ کهن', en: 'Parchment' },
  { id: 'plaster', fa: 'گچ‌بری', en: 'Carved Plaster' },
  { id: 'night', fa: 'سرمه‌ای کویر', en: 'Desert Night' },
]);

export const KNOTWORK_LINE_STYLES = Object.freeze([
  { id: 'filigree', fa: 'تذهیب', en: 'Filigree' },
  { id: 'ribbon', fa: 'نوار گره', en: 'Strapwork' },
  { id: 'minimal', fa: 'خط ساده', en: 'Minimal' },
]);

export const KNOTWORK_FRAMES = Object.freeze([
  { id: 'none', fa: 'بی‌قاب', en: 'None' },
  { id: 'hairline', fa: 'قاب زرین', en: 'Gold Rule' },
  { id: 'double', fa: 'قاب دوتایی', en: 'Double Frame' },
  { id: 'arch', fa: 'طاق ایرانی', en: 'Persian Arch' },
]);

export const KNOTWORK_COLLECTIONS = Object.freeze([
  {
    id: 'shamsa',
    fa: 'شمسه‌های ایرانی',
    en: 'Persian Rosettes',
    blurbFa: 'شمسه‌های ۶ تا ۱۶پر برگرفته از گنبدها و کتاب‌آرایی ایران.',
    blurbEn: 'Six- to sixteen-fold rosettes drawn from domes and illumination.',
    motif: 'shamsa',
    target: 12,
    rewardFa: 'قاب طاق ایرانی',
    rewardEn: 'Persian Arch frame',
  },
  {
    id: 'stars',
    fa: 'ستاره‌های هندسی',
    en: 'Geometric Stars',
    blurbFa: 'ستاره‌های تودرتو با دوران منظم و تناسب دقیق.',
    blurbEn: 'Nested rotating star polygons governed by exact proportion.',
    motif: 'star',
    target: 12,
    rewardFa: 'پالت طلایی',
    rewardEn: 'Gilded Gold palette',
  },
  {
    id: 'girih',
    fa: 'گره‌های هشت و دوازده',
    en: '8 & 12 Girih Knots',
    blurbFa: 'نواربندی‌های پیوسته که لبه‌به‌لبه به هم گره می‌خورند.',
    blurbEn: 'Continuous interlaced strapwork that joins edge to edge.',
    motif: 'girih',
    target: 12,
    rewardFa: 'سبک نوار گره',
    rewardEn: 'Strapwork line style',
  },
  {
    id: 'tilework',
    fa: 'نقوش کاشی‌کاری',
    en: 'Glazed Tilework',
    blurbFa: 'تکرارهای معرق و معقلی با ریتم آرام و متوازن.',
    blurbEn: 'Moarraq and bannai tile tessellations in calm rhythmic balance.',
    motif: 'tilework',
    target: 12,
    rewardFa: 'پالت کاشی سبز',
    rewardEn: 'Tile Emerald palette',
  },
  {
    id: 'monuments',
    fa: 'بناهای تاریخی ایران',
    en: 'Iranian Monuments',
    blurbFa: 'قطعات ویژه با الهام از کاشان، اصفهان، یزد، شیراز، تبریز و مراغه.',
    blurbEn: 'Signature medallions inspired by Kashan, Isfahan, Yazd, Shiraz, Tabriz and Maragheh.',
    motif: 'monument',
    target: 12,
    rewardFa: 'تزئین پایانی جهان',
    rewardEn: 'Masterpiece Crest',
  },
]);

const MONUMENT_TITLES = [
  { fa: 'خانهٔ بروجردی کاشان', en: 'Borujerdi House' },
  { fa: 'مسجد شیخ لطف‌الله', en: 'Sheikh Lotfollah' },
  { fa: 'تکیه امیرچخماق یزد', en: 'Amir Chakhmaq' },
  { fa: 'نصیرالملک شیراز', en: 'Nasir al-Mulk' },
  { fa: 'مسجد کبود تبریز', en: 'Blue Mosque Tabriz' },
  { fa: 'گنبد نیشابور', en: 'Neyshabur Dome' },
  { fa: 'ایوان ریگستان', en: 'Registan Iwan' },
  { fa: 'ارگ تاریخی بم', en: 'Arg-e Bam' },
  { fa: 'رصدخانهٔ مراغه', en: 'Maragheh Observatory' },
  { fa: 'آرامگاه شیخ صفی', en: 'Ardabil Sanctuary' },
  { fa: 'باغ شازده کرمان', en: 'Shazdeh Garden' },
  { fa: 'میدان نقش‌جهان', en: 'Naqsh-e Jahan' },
];

/**
 * Deterministic square-grid outward spiral coordinates starting at (0, 0).
 * Every tile sits on integer (gx, gy) with exact unit spacing so adjacent tiles
 * share full flush edges with zero gaps and zero overlaps at every zoom level.
 */
export function spiralCoords(count) {
  const out = [];
  if (count <= 0) return out;
  let x = 0;
  let y = 0;
  out.push({ gx: x, gy: y });
  let stepLen = 1;
  const dirs = [[1, 0], [0, -1], [-1, 0], [0, 1]];
  let dirIdx = 0;
  while (out.length < count) {
    for (let repeat = 0; repeat < 2 && out.length < count; repeat++) {
      const [dx, dy] = dirs[dirIdx % 4];
      for (let s = 0; s < stepLen && out.length < count; s++) {
        x += dx;
        y += dy;
        out.push({ gx: x, gy: y });
      }
      dirIdx++;
    }
    stepLen++;
  }
  return out;
}

const FOLDS_BY_INDEX = [6, 8, 8, 10, 12, 8, 10, 12, 16, 8, 12, 16];
const RARITY_BY_SLOT = ['base', 'base', 'base', 'base', 'base', 'rare', 'rare', 'base', 'rare', 'rare', 'master', 'master'];

export function buildKnotworkCatalog(extraTiles = []) {
  const totalBase = KNOTWORK_COLLECTIONS.length * 12;
  const coords = spiralCoords(totalBase + extraTiles.length);
  const tiles = [];

  // Interleave families across the spiral so the canvas blooms with balanced variety.
  for (let i = 0; i < totalBase; i++) {
    const slot = Math.floor(i / KNOTWORK_COLLECTIONS.length);
    const colIndex = i % KNOTWORK_COLLECTIONS.length;
    const col = KNOTWORK_COLLECTIONS[colIndex];
    const folds = FOLDS_BY_INDEX[slot % FOLDS_BY_INDEX.length];
    const rotation = ((slot * 15 + colIndex * 30) % 360) * (Math.PI / 180);
    const rarity = RARITY_BY_SLOT[slot % RARITY_BY_SLOT.length];
    const mon = col.id === 'monuments' ? MONUMENT_TITLES[slot % MONUMENT_TITLES.length] : null;
    tiles.push({
      id: `kw-${col.id}-${String(slot + 1).padStart(2, '0')}`,
      index: i,
      gx: coords[i].gx,
      gy: coords[i].gy,
      collectionId: col.id,
      motif: col.motif,
      slot: slot + 1,
      folds,
      innerRatio: 0.36 + ((slot * 7 + colIndex * 3) % 5) * 0.045,
      ringCount: 1 + ((slot + colIndex) % 3),
      rotation,
      rarity,
      // Campaign threshold: evenly spaced across the 180 levels plus mirror/chapter milestones.
      unlockLevelCount: i === 0 ? 0 : Math.min(180, i * 3),
      unlockChapter: col.id === 'monuments' ? slot + 1 : null,
      titleFa: mon ? mon.fa : `${col.fa} · نقش ${slot + 1}`,
      titleEn: mon ? mon.en : `${col.en} · Motif ${slot + 1}`,
    });
  }

  extraTiles.forEach((ext, idx) => {
    const i = totalBase + idx;
    tiles.push({
      ...ext,
      index: i,
      gx: coords[i].gx,
      gy: coords[i].gy,
    });
  });

  return tiles;
}

export const KNOTWORK_TILES = Object.freeze(buildKnotworkCatalog());

/**
 * Derive unlocked tiles strictly from saved player progress.
 * Deterministic and idempotent — unlocking never duplicates or loses tiles.
 */
export function computeKnotworkUnlockState(progress = {}, catalog = KNOTWORK_TILES) {
  const levels = progress.levels || {};
  const levelEntries = Object.entries(levels).filter(([, e]) => e?.done);
  const completedLevels = levelEntries.length;
  const perfectLevels = levelEntries.filter(([, e]) => (e.stars || 0) >= 3).length;
  const mirrorDone = Object.values(progress.mirror || {}).filter((e) => e?.done).length;
  const dailyDone = Object.values(progress.daily || {}).filter((e) => e?.done).length;
  const liveSolved = Number(progress.live?.solved) || 0;

  // Chapter completion detection (matches CHAPTER_SIZES in achievements.js)
  const CHAPTER_SIZES = { 1: 8, 2: 10, 3: 12, 4: 14, 5: 16, 6: 12, 7: 18, 8: 18, 9: 18, 10: 18, 11: 18, 12: 18 };
  const byChapter = {};
  for (const [id, entry] of levelEntries) {
    const ch = Number.isInteger(entry?.chapter) ? entry.chapter : Number((/^c(\d+)-/.exec(String(id)) || [])[1] || 0);
    if (ch) byChapter[ch] = (byChapter[ch] || 0) + 1;
  }
  const completedChapters = Object.entries(CHAPTER_SIZES)
    .filter(([ch, size]) => (byChapter[ch] || 0) >= size)
    .map(([ch]) => Number(ch));

  // Bonus credit from perfect solves, mirror puzzles, daily knots, and live puzzles
  // makes progression rewarding without making completion trivial.
  const effectiveScore = completedLevels
    + Math.floor(perfectLevels / 4)
    + mirrorDone
    + Math.floor(dailyDone / 2)
    + Math.floor(liveSolved / 2);

  const unlockedIds = [];
  const unlockedSet = new Set();

  for (const tile of catalog) {
    const byChapterDone = tile.unlockChapter != null && completedChapters.includes(tile.unlockChapter);
    const byScore = effectiveScore >= tile.unlockLevelCount;
    if (tile.index === 0 || byChapterDone || byScore) {
      unlockedIds.push(tile.id);
      unlockedSet.add(tile.id);
    }
  }

  const collections = KNOTWORK_COLLECTIONS.map((col) => {
    const colTiles = catalog.filter((t) => t.collectionId === col.id);
    const done = colTiles.filter((t) => unlockedSet.has(t.id)).length;
    return {
      ...col,
      done,
      total: colTiles.length,
      percent: colTiles.length ? Math.round((done / colTiles.length) * 100) : 0,
      complete: colTiles.length > 0 && done >= colTiles.length,
    };
  });

  const nextTile = catalog.find((t) => !unlockedSet.has(t.id)) || null;
  const completedCollections = collections.filter((c) => c.complete).map((c) => c.id);

  return {
    unlockedIds,
    unlockedCount: unlockedIds.length,
    totalTiles: catalog.length,
    percent: catalog.length ? Math.round((unlockedIds.length / catalog.length) * 100) : 0,
    effectiveScore,
    completedLevels,
    perfectLevels,
    mirrorDone,
    dailyDone,
    liveSolved,
    completedChapters,
    collections,
    completedCollections,
    nextTile,
    remainingForNext: nextTile ? Math.max(1, nextTile.unlockLevelCount - effectiveScore) : 0,
  };
}

/**
 * Determine which orthogonal neighbours of a tile are also unlocked so the
 * renderer draws continuous edge strapwork connectors with zero gaps.
 */
export function getConnectedEdges(tile, unlockedCoordsSet) {
  const { gx, gy } = tile;
  return {
    right: unlockedCoordsSet.has(`${gx + 1},${gy}`),
    left: unlockedCoordsSet.has(`${gx - 1},${gy}`),
    up: unlockedCoordsSet.has(`${gx},${gy - 1}`),
    down: unlockedCoordsSet.has(`${gx},${gy + 1}`),
  };
}

export function getKnotworkPalette(id) {
  return KNOTWORK_PALETTES.find((p) => p.id === id) || KNOTWORK_PALETTES[0];
}

export function defaultKnotworkState() {
  return {
    activePalette: 'turquoise',
    background: 'deep',
    lineStyle: 'filigree',
    density: 2,
    frame: 'hairline',
    seenTileIds: ['kw-shamsa-01'],
    artworks: [],
  };
}

export function normalizeKnotworkState(raw, strict = false) {
  const base = defaultKnotworkState();
  if (raw === undefined || raw === null) return base;
  if (typeof raw !== 'object' || Array.isArray(raw)) return strict ? null : base;

  const paletteOk = raw.activePalette === undefined || KNOTWORK_PALETTES.some((p) => p.id === raw.activePalette);
  const bgOk = raw.background === undefined || KNOTWORK_BACKGROUNDS.some((b) => b.id === raw.background);
  const lineOk = raw.lineStyle === undefined || KNOTWORK_LINE_STYLES.some((l) => l.id === raw.lineStyle);
  const frameOk = raw.frame === undefined || KNOTWORK_FRAMES.some((f) => f.id === raw.frame);
  const densityOk = raw.density === undefined || (Number.isInteger(raw.density) && raw.density >= 1 && raw.density <= 3);
  if (!paletteOk || !bgOk || !lineOk || !frameOk || !densityOk) return strict ? null : base;

  let seenTileIds = base.seenTileIds;
  if (raw.seenTileIds !== undefined) {
    if (!Array.isArray(raw.seenTileIds) || raw.seenTileIds.length > 500 || raw.seenTileIds.some((id) => typeof id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(id))) {
      return strict ? null : base;
    }
    seenTileIds = [...new Set(raw.seenTileIds)];
  }

  let artworks = [];
  if (raw.artworks !== undefined) {
    if (!Array.isArray(raw.artworks) || raw.artworks.length > 40) return strict ? null : base;
    for (const item of raw.artworks) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return strict ? null : base;
      if (typeof item.id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(item.id)) return strict ? null : base;
      if (typeof item.name !== 'string' || item.name.length > 60) return strict ? null : base;
      if (typeof item.createdAt !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(item.createdAt)) return strict ? null : base;
      if (!KNOTWORK_PALETTES.some((p) => p.id === item.palette)) return strict ? null : base;
      if (!Number.isInteger(item.tileCount) || item.tileCount < 0 || item.tileCount > 500) return strict ? null : base;
      if (!Number.isInteger(item.percent) || item.percent < 0 || item.percent > 100) return strict ? null : base;
      artworks.push({
        id: item.id,
        name: item.name.trim() || 'Gereh Artwork',
        createdAt: item.createdAt,
        palette: item.palette,
        background: KNOTWORK_BACKGROUNDS.some((b) => b.id === item.background) ? item.background : 'deep',
        lineStyle: KNOTWORK_LINE_STYLES.some((l) => l.id === item.lineStyle) ? item.lineStyle : 'filigree',
        density: Number.isInteger(item.density) && item.density >= 1 && item.density <= 3 ? item.density : 2,
        frame: KNOTWORK_FRAMES.some((f) => f.id === item.frame) ? item.frame : 'hairline',
        tileCount: item.tileCount,
        percent: item.percent,
      });
    }
  }

  return {
    activePalette: raw.activePalette ?? base.activePalette,
    background: raw.background ?? base.background,
    lineStyle: raw.lineStyle ?? base.lineStyle,
    density: raw.density ?? base.density,
    frame: raw.frame ?? base.frame,
    seenTileIds,
    artworks,
  };
}

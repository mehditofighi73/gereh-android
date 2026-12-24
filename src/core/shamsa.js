// Pure geometric engine for Persian Shamsa rosettes & victory kaleidoscopes.

const TAU = Math.PI * 2;

export const SHAMSA_FOLDS = Object.freeze([4, 6, 8, 12]);

export const SHAMSA_PALETTES = Object.freeze([
  {
    id: 'isfahan',
    nameFa: 'لاجورد اصفهان',
    nameEn: 'Isfahan Lapis',
    bg0: '#070f24',
    bg1: '#132854',
    gold: '#f0b84a',
    colors: ['#38bdf8', '#2dd4bf', '#f0b84a', '#818cf8', '#f8fafc'],
  },
  {
    id: 'neyshabur',
    nameFa: 'فیروزهٔ نیشابور',
    nameEn: 'Neyshabur Turquoise',
    bg0: '#041a1d',
    bg1: '#0b383d',
    gold: '#f4c96b',
    colors: ['#2dd4bf', '#5eead4', '#fbbf24', '#38bdf8', '#fef3c7'],
  },
  {
    id: 'kashan',
    nameFa: 'یاقوت کاشان',
    nameEn: 'Kashan Ruby',
    bg0: '#1c0610',
    bg1: '#3b0f22',
    gold: '#f3b75c',
    colors: ['#fb7185', '#f43f5e', '#f59e0b', '#e879f9', '#fff1f2'],
  },
  {
    id: 'yazd',
    nameFa: 'زعفران یزد',
    nameEn: 'Yazd Saffron',
    bg0: '#1c1205',
    bg1: '#3b250b',
    gold: '#ffd166',
    colors: ['#fbbf24', '#f97316', '#34d399', '#fde68a', '#fefce8'],
  },
  {
    id: 'shiraz',
    nameFa: 'کهربای شیراز',
    nameEn: 'Shiraz Twilight',
    bg0: '#120726',
    bg1: '#281052',
    gold: '#f6ad55',
    colors: ['#c084fc', '#f472b6', '#38bdf8', '#f6ad55', '#fdf2f8'],
  },
]);

/**
 * Generates dihedral symmetric copies of point (x, y) around center (cx, cy).
 * Coordinates stay strictly normalized to input radius.
 */
export function mirrorPoints(x, y, folds = 8, cx = 0, cy = 0, reflect = true) {
  const safeFolds = Math.max(1, Math.floor(folds));
  const dx = x - cx;
  const dy = y - cy;
  const out = [];
  for (let i = 0; i < safeFolds; i++) {
    const a = (i / safeFolds) * TAU;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    out.push([cx + dx * cos - dy * sin, cy + dx * sin + dy * cos]);
    if (reflect) {
      // Mirror across the local radial axis for true architectural symmetry
      const rx = dx * cos + dy * sin;
      const ry = dx * sin - dy * cos;
      out.push([cx + rx, cy + ry]);
    }
  }
  return out;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates an animated sequence of normalized-space strokes (radius in [0, 1])
 * that weave into an authentic Persian shamsa medallion.
 */
export function buildInspirationStrokes(seed = 1, folds = 8, palette = SHAMSA_PALETTES[0]) {
  const rand = mulberry32(seed * 2654435761);
  const colors = palette.colors;
  const strokes = [];
  const sector = TAU / Math.max(4, folds);

  // Layer 1: Inner star petals
  const innerPts = [];
  const rInner = 0.14 + rand() * 0.06;
  const rMid = 0.34 + rand() * 0.1;
  for (let i = 0; i <= 18; i++) {
    const u = i / 18;
    const a = u * sector * 0.95;
    const r = rInner + (rMid - rInner) * Math.sin(u * Math.PI);
    innerPts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  strokes.push({ points: innerPts, color: colors[0], brush: 'silk', size: 0.022, reflect: true });

  // Layer 2: Interlocking geometric lace rib
  const ribPts = [];
  const ribStart = 0.36 + rand() * 0.08;
  const ribPeak = 0.66 + rand() * 0.12;
  const twist = (rand() > 0.5 ? 1 : -1) * (0.45 + rand() * 0.35);
  for (let i = 0; i <= 22; i++) {
    const u = i / 22;
    const a = u * sector * twist + 0.04;
    const r = ribStart + (ribPeak - ribStart) * Math.pow(Math.sin(u * Math.PI), 0.78);
    ribPts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  strokes.push({ points: ribPts, color: colors[1], brush: 'silk', size: 0.018, reflect: true });

  // Layer 3: Golden filigree compass sweep
  const goldPts = [];
  const gStart = 0.22 + rand() * 0.08;
  const gEnd = 0.78 + rand() * 0.09;
  for (let i = 0; i <= 26; i++) {
    const u = i / 26;
    const a = Math.sin(u * Math.PI * 2) * sector * 0.42;
    const r = gStart + (gEnd - gStart) * u;
    goldPts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  strokes.push({ points: goldPts, color: palette.gold, brush: 'filigree', size: 0.011, reflect: true });

  // Layer 4: Outer turquoise/jewel crown arc
  const crownPts = [];
  const cR = 0.64 + rand() * 0.14;
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    const a = u * sector * 0.9;
    const r = cR + Math.cos(u * Math.PI * 2) * 0.075;
    crownPts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  strokes.push({ points: crownPts, color: colors[3], brush: 'silk', size: 0.016, reflect: true });

  // Layer 5: Jeweled pearl accents along rim
  const pearlPts = [];
  const pR = 0.8 + rand() * 0.07;
  for (let i = 0; i < 4; i++) {
    const u = i / 3;
    const a = u * sector * 0.5;
    const r = pR - Math.abs(u - 0.5) * 0.11;
    pearlPts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  strokes.push({ points: pearlPts, color: colors[2], brush: 'jewel', size: 0.02, reflect: true });

  // Layer 6: Innermost heart jewel
  strokes.push({
    points: [[0.09, 0.0], [0.16, 0.06]],
    color: colors[4],
    brush: 'jewel',
    size: 0.016,
    reflect: true,
  });

  return strokes;
}

/**
 * Transforms a solved puzzle board state into a 4-way mirrored Persian Shamsa rosette SVG.
 * Every solved puzzle creates a genuinely unique architectural medallion.
 */
export function buildVictoryShamsaSvg(boardState, strandColors = [], options = {}) {
  if (!boardState || !boardState.w || !boardState.h) return '';
  const size = options.size || 240;
  const cx = size / 2;
  const cy = size / 2;
  const quadSpan = size * 0.35;
  const stepX = quadSpan / boardState.w;
  const stepY = quadSpan / boardState.h;
  const strokeW = Math.max(2.2, Math.min(stepX, stepY) * 0.52);

  const strandPaths = boardState.strands
    .map((strand, c) => {
      if (!strand || strand.length < 1) return '';
      const pts = strand
        .map((idx) => {
          const gx = idx % boardState.w;
          const gy = Math.floor(idx / boardState.w);
          return `${((gx + 0.5) * stepX).toFixed(1)},${((gy + 0.5) * stepY).toFixed(1)}`;
        })
        .join(' ');
      const col = strandColors[c % strandColors.length] || '#e0a13c';
      return (
        `<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="${strokeW.toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<polyline points="${pts}" fill="none" stroke="rgba(255,255,255,0.42)" stroke-width="${(strokeW * 0.24).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`
      );
    })
    .join('');

  const dotNodes = [];
  for (let c = 0; c < boardState.colors; c++) {
    const col = strandColors[c % strandColors.length] || '#e0a13c';
    for (const idx of boardState.dotCells[c] || []) {
      const x = ((idx % boardState.w) + 0.5) * stepX;
      const y = (Math.floor(idx / boardState.w) + 0.5) * stepY;
      dotNodes.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(strokeW * 0.42).toFixed(1)}" fill="${col}" stroke="#f3c563" stroke-width="0.9"/>`);
    }
  }

  const quadrant = `<g>${strandPaths}${dotNodes.join('')}</g>`;
  const ringR = size * 0.46;
  const starPts = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU - Math.PI / 2;
    const r = i % 2 === 0 ? size * 0.49 : size * 0.425;
    starPts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
  }

  // Unique 4-quadrant mirror rosette using the exact solved tilework paths
  return `<svg class="win-preview win-preview--shamsa" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <radialGradient id="shamsa-bg" cx="50%" cy="50%" r="52%">
        <stop offset="0%" stop-color="#1a2c4f"/>
        <stop offset="100%" stop-color="#091124"/>
      </radialGradient>
    </defs>
    <circle cx="${cx}" cy="${cy}" r="${size * 0.49}" fill="url(#shamsa-bg)"/>
    <polygon points="${starPts.join(' ')}" fill="none" stroke="rgba(240,184,74,0.28)" stroke-width="1"/>
    <circle cx="${cx}" cy="${cy}" r="${ringR}" fill="none" stroke="rgba(240,184,74,0.45)" stroke-width="1.2"/>
    <g transform="translate(${cx},${cy}) rotate(45)">
      <g transform="scale(0.88,0.88)">
        <g transform="scale(1,1)">${quadrant}</g>
        <g transform="scale(-1,1)">${quadrant}</g>
        <g transform="scale(1,-1)">${quadrant}</g>
        <g transform="scale(-1,-1)">${quadrant}</g>
      </g>
    </g>
    <circle cx="${cx}" cy="${cy}" r="${size * 0.055}" fill="#091124" stroke="#f0b84a" stroke-width="1.6"/>
    <circle cx="${cx}" cy="${cy}" r="${size * 0.022}" fill="#f0b84a"/>
  </svg>`;
}

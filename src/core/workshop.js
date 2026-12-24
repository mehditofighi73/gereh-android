// Living Persian Architecture Workshop ("کارگاه گره") core model.
// Transforms real solved puzzle strands into multi-stage architectural patterns.

export const WORKSHOP_PRESETS = Object.freeze([
  { id: 'girih', fa: 'گره‌چینی', en: 'Girih Lattice', folds: 4 },
  { id: 'shamsa', fa: 'شمسهٔ گردون', en: 'Shamsa Rosette', folds: 8 },
  { id: 'kashikari', fa: 'کاشی‌کاری معرق', en: 'Glazed Tilework', folds: 6 },
  { id: 'mihrab', fa: 'محراب و ایوان', en: 'Arch & Iwan', folds: 12 },
]);

export const WORKSHOP_STAGES = Object.freeze([
  { id: 0, fa: 'خطوط اولیه', en: 'Solved Lines', noteFa: 'مسیر واقعی که در معما رسم کرده‌ای.', noteEn: 'The exact strands you solved on the board.' },
  { id: 1, fa: 'تقارن و دوران', en: 'Symmetry & Fold', noteFa: 'انعکاس و دوران هندسی پیرامون مرکز.', noteEn: 'Mirror reflections and rotational folds around the center.' },
  { id: 2, fa: 'تکرار کاشی', en: 'Tessellation', noteFa: 'گسترش نقش روی شبکهٔ معماری.', noteEn: 'Repeating the unit across an architectural lattice.' },
  { id: 3, fa: 'اثر نهایی', en: 'Finished Piece', noteFa: 'عمق، تذهیب و قابِ آمادهٔ نمایش و خروجی.', noteEn: 'Final depth, gold inlay, and framing ready for export.' },
]);

/**
 * Convert a solved game state into a compact serializable blueprint.
 */
export function stateToWorkshopBlueprint(state, meta = {}) {
  if (!state || !Array.isArray(state.strands) || !state.w || !state.h) return null;
  const strands = state.strands
    .filter((seg) => Array.isArray(seg) && seg.length >= 2)
    .map((seg) => seg.map((cell) => [
      Number(((cell % state.w) + 0.5) / state.w),
      Number((Math.floor(cell / state.w) + 0.5) / state.h),
    ]));
  if (!strands.length) return null;
  return {
    id: meta.id || `ws-${Date.now()}`,
    title: meta.title || (meta.lang === 'en' ? 'Solved Pattern' : 'نقش حل‌شده'),
    w: state.w,
    h: state.h,
    preset: WORKSHOP_PRESETS.some((p) => p.id === meta.preset) ? meta.preset : 'shamsa',
    palette: meta.palette || 'turquoise',
    folds: Number.isInteger(meta.folds) ? meta.folds : 8,
    createdAt: meta.createdAt || new Date().toISOString().slice(0, 10),
    strands,
  };
}

/**
 * Curated starter blueprint so players can explore the workshop immediately
 * even before solving their first campaign puzzle.
 */
export function starterWorkshopBlueprint() {
  return {
    id: 'ws-starter',
    title: 'شمسهٔ آغازین',
    w: 4,
    h: 4,
    preset: 'shamsa',
    palette: 'turquoise',
    folds: 8,
    createdAt: '2026-01-01',
    strands: [
      [[0.125, 0.125], [0.375, 0.125], [0.375, 0.375], [0.625, 0.375], [0.625, 0.125], [0.875, 0.125]],
      [[0.125, 0.375], [0.125, 0.625], [0.375, 0.625], [0.375, 0.875]],
      [[0.875, 0.375], [0.875, 0.625], [0.625, 0.625], [0.625, 0.875]],
    ],
  };
}

export function renderWorkshopCanvas(canvas, blueprint, opts = {}) {
  if (!canvas || !blueprint) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const size = opts.size || canvas.width || 600;
  const dpr = opts.dpr || 1;
  const stage = Math.max(0, Math.min(3, Number(opts.stage ?? 3)));
  const preset = opts.preset || blueprint.preset || 'shamsa';
  const folds = Math.max(4, Math.min(16, Number(opts.folds ?? blueprint.folds ?? 8)));
  const showGuides = opts.showGuides !== false;
  const pal = opts.palette || {
    bg0: '#071b24',
    bg1: '#0d3140',
    primary: '#2fb8a6',
    secondary: '#6ae3d0',
    accent: '#e0a13c',
  };
  const colors = [pal.primary, pal.accent, pal.secondary, '#e0662f', '#7ba3ff'];

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Background field
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.05, size / 2, size / 2, size * 0.72);
  g.addColorStop(0, pal.bg1);
  g.addColorStop(1, pal.bg0);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.39;

  // Stage 0: clean solved board paths
  if (stage === 0) {
    const bw = size * 0.66;
    const ox = (size - bw) / 2;
    const oy = (size - bw) / 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    const cols = blueprint.w || 4;
    const rows = blueprint.h || 4;
    for (let i = 0; i <= cols; i++) {
      ctx.beginPath();
      ctx.moveTo(ox + (i / cols) * bw, oy);
      ctx.lineTo(ox + (i / cols) * bw, oy + bw);
      ctx.stroke();
    }
    for (let j = 0; j <= rows; j++) {
      ctx.beginPath();
      ctx.moveTo(ox, oy + (j / rows) * bw);
      ctx.lineTo(ox + bw, oy + (j / rows) * bw);
      ctx.stroke();
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    blueprint.strands.forEach((seg, idx) => {
      ctx.beginPath();
      seg.forEach(([nx, ny], i) => {
        const px = ox + nx * bw;
        const py = oy + ny * bw;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = colors[idx % colors.length];
      ctx.lineWidth = Math.max(4, size * 0.028);
      ctx.stroke();
      // endpoints
      [seg[0], seg[seg.length - 1]].forEach(([nx, ny]) => {
        ctx.beginPath();
        ctx.arc(ox + nx * bw, oy + ny * bw, size * 0.026, 0, Math.PI * 2);
        ctx.fillStyle = colors[idx % colors.length];
        ctx.fill();
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 2;
        ctx.stroke();
      });
    });
    ctx.restore();
    return;
  }

  // Optional compass & symmetry guides
  if (showGuides) {
    ctx.save();
    ctx.strokeStyle = pal.accent;
    ctx.globalAlpha = 0.2;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    for (let i = 0; i < folds; i++) {
      const a = (i / folds) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * radius * 1.15, cy + Math.sin(a) * radius * 1.15);
      ctx.stroke();
    }
    [0.36, 0.68, 1.0].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * r, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.restore();
  }

  // Helper to stroke one radial fold motif
  function drawUnit(ox, oy, unitR, unitFolds, withGlow) {
    ctx.save();
    ctx.translate(ox, oy);
    for (let f = 0; f < unitFolds; f++) {
      const angle = (f / unitFolds) * Math.PI * 2;
      for (const mirror of [1, -1]) {
        ctx.save();
        ctx.rotate(angle);
        ctx.scale(1, mirror);
        blueprint.strands.forEach((seg, idx) => {
          const color = colors[idx % colors.length];
          ctx.beginPath();
          seg.forEach(([nx, ny], i) => {
            const x = nx * unitR * 0.92 + unitR * 0.06;
            const y = (ny - 0.5) * unitR * (preset === 'girih' ? 0.58 : 0.44);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          if (withGlow) {
            ctx.shadowColor = color;
            ctx.shadowBlur = Math.max(4, unitR * 0.08);
          }
          ctx.strokeStyle = color;
          ctx.lineWidth = Math.max(2, unitR * (stage >= 3 ? 0.046 : 0.036));
          ctx.stroke();
          if (stage >= 3) {
            ctx.shadowBlur = 0;
            ctx.strokeStyle = 'rgba(255,255,255,0.42)';
            ctx.lineWidth = Math.max(0.8, unitR * 0.011);
            ctx.stroke();
          }
        });
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // Stage 2+: architectural tessellation repeats
  if (stage >= 2) {
    const satelliteR = radius * (preset === 'kashikari' ? 0.46 : 0.36);
    const orbit = radius * (preset === 'mihrab' ? 0.88 : 0.78);
    ctx.save();
    ctx.globalAlpha = stage >= 3 ? 0.52 : 0.42;
    const count = preset === 'girih' ? 4 : 6;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (preset === 'girih' ? Math.PI / 4 : 0);
      drawUnit(cx + Math.cos(a) * orbit, cy + Math.sin(a) * orbit, satelliteR, Math.min(8, folds), false);
    }
    ctx.restore();
  }

  // Central focal motif
  drawUnit(cx, cy, radius, folds, stage >= 3);

  // Stage 3: gilded centerpiece & architectural frame
  if (stage >= 3) {
    ctx.save();
    // central rosette
    ctx.beginPath();
    for (let i = 0; i < folds * 2; i++) {
      const a = (i / (folds * 2)) * Math.PI * 2 - Math.PI / 2;
      const rr = i % 2 === 0 ? radius * 0.18 : radius * 0.085;
      const px = cx + Math.cos(a) * rr;
      const py = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = pal.accent;
    ctx.globalAlpha = 0.88;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.stroke();

    // outer medallion ring
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = Math.max(1.5, size * 0.004);
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.02, 0, Math.PI * 2);
    ctx.stroke();

    // frame border
    const pad = size * 0.04;
    ctx.globalAlpha = 0.65;
    ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);
    ctx.globalAlpha = 0.3;
    ctx.strokeRect(pad + 6, pad + 6, size - (pad + 6) * 2, size - (pad + 6) * 2);
    ctx.restore();
  }

  ctx.restore();
}

export function normalizeWorkshopState(raw, strict = false) {
  if (raw === undefined || raw === null) return { items: [] };
  if (typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.items)) {
    return strict ? null : { items: [] };
  }
  if (raw.items.length > 30) return strict ? null : { items: [] };
  const items = [];
  for (const it of raw.items) {
    if (!it || typeof it !== 'object' || Array.isArray(it)) return strict ? null : { items: [] };
    if (typeof it.id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(it.id)) return strict ? null : { items: [] };
    if (typeof it.title !== 'string' || it.title.length > 60) return strict ? null : { items: [] };
    if (!Array.isArray(it.strands) || !it.strands.length || it.strands.length > 16) return strict ? null : { items: [] };
    items.push({
      id: it.id,
      title: it.title.trim() || 'Pattern',
      w: Number.isInteger(it.w) ? Math.max(2, Math.min(12, it.w)) : 4,
      h: Number.isInteger(it.h) ? Math.max(2, Math.min(12, it.h)) : 4,
      preset: WORKSHOP_PRESETS.some((p) => p.id === it.preset) ? it.preset : 'shamsa',
      palette: typeof it.palette === 'string' ? it.palette : 'turquoise',
      folds: Number.isInteger(it.folds) ? Math.max(4, Math.min(16, it.folds)) : 8,
      createdAt: typeof it.createdAt === 'string' ? it.createdAt.slice(0, 10) : '2026-01-01',
      strands: it.strands.map((seg) => seg.slice(0, 100).map((pt) => [Number(pt[0]) || 0, Number(pt[1]) || 0])),
    });
  }
  return { items };
}

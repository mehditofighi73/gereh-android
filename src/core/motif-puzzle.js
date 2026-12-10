import { expandMotif, validateMotif } from './motif.js';
import { createStudioPuzzle } from './studio.js';
import { hashString } from './rng.js';
import { scorePuzzleQuality } from './puzzle-quality.js';

function rasterizeSegment(a, b, w, h, output) {
  const x0 = Math.round(1 + a[0] * (w - 3));
  const y0 = Math.round(1 + a[1] * (h - 3));
  const x1 = Math.round(1 + b[0] * (w - 3));
  const y1 = Math.round(1 + b[1] * (h - 3));
  let x = x0, y = y0;
  const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
  let error = dx + dy;

  while (true) {
    if (x > 0 && y > 0 && x < w - 1 && y < h - 1) output.add(y * w + x);
    if (x === x1 && y === y1) break;
    const twice = 2 * error;
    if (twice >= dy) { error += dy; x += sx; }
    if (twice <= dx) { error += dx; y += sy; }
  }
}

function pickEvenly(cells, count) {
  if (count >= cells.length) return cells.slice();
  const picked = [];
  for (let i = 0; i < count; i++) {
    picked.push(cells[Math.floor(((i + 0.5) * cells.length) / count)]);
  }
  return picked;
}

/**
 * Project a radial motif onto an interior square grid, then ask the normal
 * Studio generator to prove that the resulting obstacle layout is playable.
 * The projection is intentionally approximate: arbitrary radial symmetries
 * cannot be represented exactly on a square cell lattice.
 */
export function createPuzzleFromMotif(rawMotif, options = {}) {
  const checked = validateMotif(rawMotif);
  if (!checked.valid) return { ok: false, error: 'نقش برای تبدیل معتبر نیست.', details: checked.errors };

  const w = Number(options.w ?? 8);
  const h = Number(options.h ?? 8);
  const colors = Number(options.colors ?? 4);
  const budgetMs = Number(options.budgetMs ?? 1200);
  const seed = Number.isInteger(options.seed) ? options.seed >>> 0 : hashString(JSON.stringify(checked.motif));

  if (!Number.isInteger(w) || w < 4 || w > 8 || w !== h ||
      !Number.isInteger(colors) || colors < 2 || colors > 6 ||
      !Number.isInteger(budgetMs) || budgetMs < 100 || budgetMs > 1200) {
    return { ok: false, error: 'تنظیمات صفحه معتبر نیست.' };
  }

  const paths = expandMotif(checked.motif);
  const candidates = new Set();
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) rasterizeSegment(path[i - 1], path[i], w, h, candidates);
  }

  const even = [], odd = [];
  for (const index of candidates) {
    const x = index % w, y = Math.floor(index / w);
    ((x + y) % 2 === 0 ? even : odd).push([x, y]);
  }
  if (!even.length || !odd.length) {
    return { ok: false, error: 'این نقش روی شبکه مانع‌های متوازن کافی ایجاد نمی‌کند.' };
  }

  const maxPairs = Math.min(7, even.length, odd.length, Math.floor((w * h) / 8));
  const deadline = Date.now() + budgetMs;
  let best = null;
  let attempts = 0;
  // Search a small deterministic candidate set. Never exceed the overall
  // conversion budget, and keep the best valid board rather than the first.
  for (let pairs = maxPairs; pairs >= 1 && attempts < 8; pairs--) {
    for (let variant = 0; variant < 2 && attempts < 8; variant++) {
      const remaining = deadline - Date.now();
      if (remaining < 110) break;
      const selected = [...pickEvenly(even, pairs), ...pickEvenly(odd, pairs)];
      const result = createStudioPuzzle({
        w, h, colors, wallPattern: 'none',
        walls: selected,
        seed: (seed + pairs * 97 + variant * 7919) >>> 0,
        budgetMs: Math.min(170, remaining - 20),
      });
      attempts++;
      if (!result.ok) continue;
      const quality = scorePuzzleQuality(result.level);
      if (!best || quality > best.quality) best = { ...result, quality, selected };
      if (quality >= 82) break;
    }
    if (best?.quality >= 82 || Date.now() >= deadline - 110) break;
  }

  if (best) {
    const { selected, quality, ...bestResult } = best;
    return {
      ...bestResult,
      quality: {
        score: quality,
        label: quality >= 78 ? 'excellent' : quality >= 62 ? 'good' : 'playable',
        attempts,
      },
      motif: {
        symmetry: checked.motif.symmetry,
        reflect: checked.motif.reflect,
        obstacleCount: selected.length,
      },
    };
  }

  return {
    ok: false,
    error: 'این نقش با این اندازه به چیدمان حل‌پذیر تبدیل نشد. نقش را کمی ساده‌تر کن یا اندازهٔ صفحه را تغییر بده.',
  };
}

import { generateLevel, WALL_PATTERNS } from './generator.js';
import { normalizeLevel, validateLevel } from './level.js';
import { hashString } from './rng.js';

export const STUDIO_CODE_PREFIX = 'G1-';
export const MAX_STUDIO_CODE_LENGTH = 4096;
const MIN_SIZE = 4;
const MAX_SIZE = 8;
const MIN_COLORS = 2;
const MAX_COLORS = 6;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isInt = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function validateCoordinates(list, tupleSize, w, h, label, maxItems) {
  if (!Array.isArray(list) || list.length > maxItems) return [`${label}: invalid list`];
  const errors = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!Array.isArray(item) || item.length !== tupleSize || !isInt(item[0], 0, w - 1) || !isInt(item[1], 0, h - 1)) {
      errors.push(`${label}: invalid coordinate at ${i}`);
    }
  }
  return errors;
}

/** Validate untrusted puzzle data before passing it to the game engine. */
export function validateStudioLevel(raw) {
  const errors = [];
  if (!isObject(raw)) return { valid: false, errors: ['Puzzle must be an object.'] };

  const { w, h, colors } = raw;
  if (!isInt(w, MIN_SIZE, MAX_SIZE) || !isInt(h, MIN_SIZE, MAX_SIZE)) {
    return { valid: false, errors: ['Board dimensions must be between 4 and 8.'] };
  }
  if (w !== h) return { valid: false, errors: ['Studio share codes currently require a square board.'] };
  if (!isInt(colors, MIN_COLORS, MAX_COLORS)) {
    return { valid: false, errors: ['Colour count must be between 2 and 6.'] };
  }

  const wallCells = raw.walls ?? [];
  errors.push(...validateCoordinates(wallCells, 2, w, h, 'walls', w * h));
  if (Array.isArray(wallCells)) {
    const seenWalls = new Set();
    for (const wall of wallCells) {
      if (!Array.isArray(wall) || wall.length !== 2 ||
          !isInt(wall[0], 0, w - 1) || !isInt(wall[1], 0, h - 1)) continue;
      const [x, y] = wall;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        errors.push('walls: frame cells must remain open');
      }
      const key = y * w + x;
      if (seenWalls.has(key)) errors.push('walls: duplicate cell');
      seenWalls.add(key);
    }
  }
  if (!Array.isArray(raw.dots) || raw.dots.length > w * h) {
    errors.push('dots: invalid list');
  } else {
    const dotCells = new Set();
    for (let i = 0; i < raw.dots.length; i++) {
      const dot = raw.dots[i];
      if (!Array.isArray(dot) || dot.length !== 3 ||
          !isInt(dot[0], 0, w - 1) || !isInt(dot[1], 0, h - 1) ||
          !isInt(dot[2], 0, colors - 1)) {
        errors.push(`dots: invalid entry at ${i}`);
        continue;
      }
      const key = dot[1] * w + dot[0];
      if (dotCells.has(key)) errors.push('dots: duplicate cell');
      dotCells.add(key);
    }
  }

  if (!Array.isArray(raw.solution) || raw.solution.length !== colors) {
    errors.push('solution: one strand is required per colour');
  } else {
    for (let i = 0; i < raw.solution.length; i++) {
      errors.push(...validateCoordinates(raw.solution[i], 2, w, h, `solution[${i}]`, w * h));
    }
  }

  if (raw.prefill !== undefined && !isObject(raw.prefill)) errors.push('prefill: invalid object');
  if (isObject(raw.prefill)) {
    for (const [key, cells] of Object.entries(raw.prefill)) {
      if (!isInt(Number(key), 0, colors - 1)) {
        errors.push('prefill: invalid colour index');
        continue;
      }
      errors.push(...validateCoordinates(cells, 2, w, h, `prefill[${key}]`, w * h));
    }
  }

  if (raw.wallPattern !== undefined && !WALL_PATTERNS.includes(raw.wallPattern)) {
    errors.push('wallPattern: unsupported pattern');
  }

  if (errors.length) return { valid: false, errors };

  try {
    const candidate = {
      id: typeof raw.id === 'string' ? raw.id.slice(0, 80) : 'studio-import',
      chapter: 0,
      name: { fa: 'گرهِ ساخته‌شده', en: 'Studio Knot' },
      difficulty: Math.min(5, Math.max(1, Math.ceil((w * h) / 12))),
      ...raw,
      colors,
    };
    const structuralErrors = validateLevel(normalizeLevel(candidate));
    return { valid: structuralErrors.length === 0, errors: structuralErrors, level: candidate };
  } catch {
    return { valid: false, errors: ['Puzzle structure could not be read safely.'] };
  }
}


function studioLevelId(level, seed) {
  const signature = {
    w: level.w,
    h: level.h,
    colors: level.colors,
    walls: level.walls ?? [],
    dots: level.dots,
    solution: level.solution,
    prefill: level.prefill ?? {},
    wallPattern: level.wallPattern ?? 'none',
    seed: seed >>> 0,
  };
  return `studio-${(seed >>> 0).toString(16)}-${hashString(JSON.stringify(signature)).toString(16)}`;
}

function toBase64Url(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** Produce a compact, portable, offline share code for a validated puzzle. */
export function encodeStudioCode(level) {
  const checked = validateStudioLevel(level);
  if (!checked.valid) throw new Error(checked.errors.join('; '));
  const payload = {
    schema: 1,
    w: level.w,
    h: level.h,
    colors: level.colors,
    walls: level.walls ?? [],
    dots: level.dots,
    solution: level.solution,
    prefill: level.prefill ?? {},
    wallPattern: level.wallPattern ?? 'none',
    seed: Number.isInteger(level.seed) ? level.seed >>> 0 : 1,
  };
  const code = STUDIO_CODE_PREFIX + toBase64Url(JSON.stringify(payload));
  if (code.length > MAX_STUDIO_CODE_LENGTH) throw new Error('Puzzle code is too large.');
  return code;
}

/** Decode and fully validate a share code; never trust imported coordinates. */
export function decodeStudioCode(code) {
  if (typeof code !== 'string' || code.length > MAX_STUDIO_CODE_LENGTH ||
      !code.startsWith(STUDIO_CODE_PREFIX)) {
    return { ok: false, error: 'کد گره معتبر نیست.' };
  }
  try {
    const payload = JSON.parse(fromBase64Url(code.slice(STUDIO_CODE_PREFIX.length)));
    if (!isObject(payload) || payload.schema !== 1) {
      return { ok: false, error: 'نسخهٔ کد پشتیبانی نمی‌شود.' };
    }
    const checked = validateStudioLevel(payload);
    if (!checked.valid) return { ok: false, error: 'ساختار معما معتبر نیست.', details: checked.errors };
    const seed = isInt(payload.seed, 0, 0xffffffff) ? payload.seed : 1;
    return {
      ok: true,
      level: {
        ...checked.level,
        id: studioLevelId(payload, seed),
        chapter: 0,
        name: { fa: 'گرهِ واردشده', en: 'Imported Knot' },
        seed,
      },
    };
  } catch {
    return { ok: false, error: 'خواندن کد گره ممکن نشد.' };
  }
}

/** Generate a solvable custom board using the same verified engine as campaign levels. */
export function createStudioPuzzle(config = {}) {
  const w = Number(config.w);
  const h = Number(config.h);
  const colors = Number(config.colors);
  const wallPattern = config.wallPattern ?? 'none';
  const seed = Number(config.seed) >>> 0;
  const budgetMs = Number(config.budgetMs ?? 1200);
  const hasCustomWalls = config.walls !== undefined;
  let customWalls;

  if (!isInt(w, MIN_SIZE, MAX_SIZE) || !isInt(h, MIN_SIZE, MAX_SIZE) ||
      !isInt(colors, MIN_COLORS, MAX_COLORS) || !WALL_PATTERNS.includes(wallPattern) ||
      !isInt(budgetMs, 100, 5000)) {
    return { ok: false, error: 'تنظیمات معما معتبر نیست.' };
  }
  if (w !== h) return { ok: false, error: 'استودیو فعلاً صفحهٔ مربعی می‌سازد.' };

  if (hasCustomWalls) {
    if (!Array.isArray(config.walls) || config.walls.length > Math.floor(w * h / 3)) {
      return { ok: false, error: 'تعداد موانع خارج از محدوده است.' };
    }
    const seen = new Set();
    customWalls = [];
    for (const cell of config.walls) {
      if (!Array.isArray(cell) || cell.length !== 2 ||
          !isInt(cell[0], 1, w - 2) || !isInt(cell[1], 1, h - 2)) {
        return { ok: false, error: 'مانع‌ها باید داخل قاب صفحه باشند.' };
      }
      const key = cell[1] * w + cell[0];
      if (seen.has(key)) return { ok: false, error: 'موانع تکراری هستند.' };
      seen.add(key);
      customWalls.push([cell[0], cell[1]]);
    }
    if (w * h - customWalls.length < colors * 2) {
      return { ok: false, error: 'خانهٔ آزاد برای تعداد رنگ‌ها کافی نیست.' };
    }
    let parity = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (seen.has(y * w + x)) continue;
        parity += (x + y) % 2 === 0 ? 1 : -1;
      }
    }
    if (Math.abs(parity) > 1) {
      return { ok: false, error: 'چیدمان مانع‌ها باید توازن خانه‌های روشن و تیره را حفظ کند.' };
    }
  }

  const generated = generateLevel({
    w, h, colors, wallPattern, seed: seed || 1, budgetMs,
    ...(hasCustomWalls ? { walls: customWalls } : {}),
  });
  if (!generated) return { ok: false, error: 'ساخت این ترکیب در زمان مجاز ممکن نشد؛ اندازه یا تعداد رنگ‌ها را کمتر کن.' };

  const level = {
    chapter: 0,
    name: { fa: 'گرهِ استودیو', en: 'Studio Knot' },
    colors,
    difficulty: Math.min(5, Math.max(1, Math.ceil((w * h) / 12))),
    seed: seed || 1,
    ...generated,
  };
  level.id = studioLevelId(level, seed || 1);
  const checked = validateStudioLevel(level);
  if (!checked.valid) return { ok: false, error: 'معمای تولیدشده از آزمون اعتبارسنجی عبور نکرد.' };

  try {
    return { ok: true, level, code: encodeStudioCode(level) };
  } catch {
    return { ok: false, error: 'ساخت کد اشتراک‌گذاری ناموفق بود.' };
  }
}

/** Bounded, branch-aware history for small editor state snapshots. */
export function createUndoHistory(initial = [], limit = 50) {
  const maxEntries = Number.isInteger(limit) && limit > 0 ? limit : 50;
  let current = [...initial];
  const past = [];
  const future = [];

  return {
    reset(value = []) {
      current = [...value];
      past.length = 0;
      future.length = 0;
    },
    commit(value) {
      past.push([...current]);
      if (past.length > maxEntries) past.shift();
      current = [...value];
      future.length = 0;
      return [...current];
    },
    undo() {
      if (!past.length) return null;
      future.push([...current]);
      current = past.pop();
      return [...current];
    },
    redo() {
      if (!future.length) return null;
      past.push([...current]);
      if (past.length > maxEntries) past.shift();
      current = future.pop();
      return [...current];
    },
    canUndo() { return past.length > 0; },
    canRedo() { return future.length > 0; },
    snapshot() { return [...current]; },
  };
}

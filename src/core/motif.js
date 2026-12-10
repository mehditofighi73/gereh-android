export const MOTIF_CODE_PREFIX = 'M1-';
export const MAX_MOTIF_CODE_LENGTH = 2048;
const SYMMETRIES = new Set([5, 8, 10]);
const MAX_POINTS = 40;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function validateMotif(raw) {
  const errors = [];
  if (!isRecord(raw)) return { valid: false, errors: ['Motif must be an object.'] };
  if (raw.schema !== 1) errors.push('Unsupported motif schema.');
  if (!SYMMETRIES.has(raw.symmetry)) errors.push('Symmetry must be 5, 8, or 10.');
  if (typeof raw.reflect !== 'boolean') errors.push('Reflection must be boolean.');
  if (typeof raw.color !== 'string' || !HEX_COLOR.test(raw.color)) errors.push('Colour must be a six-digit hex value.');
  if (!Number.isInteger(raw.width) || raw.width < 1 || raw.width > 8) errors.push('Line width must be between 1 and 8.');
  if (!Array.isArray(raw.points) || raw.points.length < 2 || raw.points.length > MAX_POINTS) {
    errors.push(`A motif needs 2 to ${MAX_POINTS} seed points.`);
  } else {
    const seen = new Set();
    for (let i = 0; i < raw.points.length; i++) {
      const point = raw.points[i];
      if (!Array.isArray(point) || point.length !== 2 ||
          !Number.isFinite(point[0]) || !Number.isFinite(point[1]) ||
          point[0] < 0.08 || point[0] > 0.95 || point[1] < 0.02 || point[1] > 0.98) {
        errors.push(`Invalid seed point at index ${i}.`);
        continue;
      }
      const key = point.map((n) => n.toFixed(5)).join(':');
      if (seen.has(key)) errors.push('Seed points must be unique.');
      seen.add(key);
    }
  }
  return errors.length ? { valid: false, errors } : {
    valid: true,
    errors: [],
    motif: {
      schema: 1,
      symmetry: raw.symmetry,
      reflect: raw.reflect,
      color: raw.color.toLowerCase(),
      width: raw.width,
      points: raw.points.map(([radius, angle]) => [radius, angle]),
    },
  };
}

function transformSeed(points, symmetry, reflected, sectorIndex) {
  const sector = (Math.PI * 2) / symmetry;
  const rotation = sectorIndex * sector;
  const cosine = Math.cos(rotation);
  const sine = Math.sin(rotation);
  return points.map(([radius, fraction]) => {
    const angle = -sector / 2 + (reflected ? 1 - fraction : fraction) * sector;
    const seedX = radius * Math.cos(angle) * 0.5;
    const seedY = radius * Math.sin(angle) * 0.5;
    const x = 0.5 + seedX * cosine - seedY * sine;
    const y = 0.5 + seedX * sine + seedY * cosine;
    // Keep coordinates stable for SVG rendering and deterministic tests.
    return [Number(x.toFixed(6)), Number(y.toFixed(6))];
  });
}

/** Expand a validated seed wedge into a deterministic radial motif. */
export function expandMotif(raw) {
  const checked = validateMotif(raw);
  if (!checked.valid) throw new Error(checked.errors.join('; '));
  const { points, symmetry, reflect } = checked.motif;
  const paths = [];
  for (let sector = 0; sector < symmetry; sector++) {
    paths.push(transformSeed(points, symmetry, false, sector));
    if (reflect) paths.push(transformSeed(points, symmetry, true, sector));
  }
  return paths;
}

function encodeBase64Url(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64Url(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - base64.length % 4) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeMotifCode(raw) {
  const checked = validateMotif(raw);
  if (!checked.valid) throw new Error(checked.errors.join('; '));
  const code = MOTIF_CODE_PREFIX + encodeBase64Url(JSON.stringify(checked.motif));
  if (code.length > MAX_MOTIF_CODE_LENGTH) throw new Error('Motif code is too large.');
  return code;
}

export function decodeMotifCode(code) {
  if (typeof code !== 'string' || code.length > MAX_MOTIF_CODE_LENGTH || !code.startsWith(MOTIF_CODE_PREFIX)) {
    return { ok: false, error: 'کد نقش معتبر نیست.' };
  }
  try {
    const raw = JSON.parse(decodeBase64Url(code.slice(MOTIF_CODE_PREFIX.length)));
    const checked = validateMotif(raw);
    if (!checked.valid) return { ok: false, error: 'ساختار نقش معتبر نیست.', details: checked.errors };
    return { ok: true, motif: checked.motif };
  } catch {
    return { ok: false, error: 'خواندن کد نقش ممکن نشد.' };
  }
}

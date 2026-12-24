// Accessible strand patterns drawn along paths in Color Accessibility Mode.
// Every colour gets a stable, unmistakably distinct geometric motif computed by
// cumulative arc-length so motifs never jump or flicker during drag, retrace,
// undo, redo, hint, or completion.

const TAU = Math.PI * 2;

export const PATTERN_IDS = Object.freeze([
  'solid-spine',
  'dash-long',
  'dots',
  'double-rail',
  'chevrons',
  'diamonds',
  'dash-dot',
  'crosshatch',
  'rings',
  'zigzag',
  'double-tick',
  'squares',
]);

export function patternForColor(index) {
  const n = PATTERN_IDS.length;
  return PATTERN_IDS[((index % n) + n) % n];
}

/** Choose crisp dark or white pattern ink based on perceived strand luminance. */
export function contrastInkForHex(hex) {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return '#ffffff';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.56 ? '#141824' : '#ffffff';
}

/** Sample evenly spaced (x, y, angle) points along an ordered polyline. */
export function samplePolyline(pts, spacing, startOffset = spacing * 0.5) {
  if (!Array.isArray(pts) || pts.length < 2 || !Number.isFinite(spacing) || spacing <= 0) {
    return [];
  }
  const samples = [];
  let nextDist = Math.max(0.01, startOffset);
  let travelled = 0;

  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 0.001) continue;
    const angle = Math.atan2(dy, dx);
    while (nextDist <= travelled + segLen) {
      const t = (nextDist - travelled) / segLen;
      samples.push({
        x: x0 + dx * t,
        y: y0 + dy * t,
        angle,
        index: samples.length,
      });
      nextDist += spacing;
    }
    travelled += segLen;
  }
  return samples;
}

/**
 * Draw the stable accessibility pattern directly over a strand's polyline points.
 * Balanced save/restore guaranteed; avoids shadowBlur for smooth mobile FPS.
 */
export function drawStrandPattern(ctx, pts, colorIndex, strandHex, cellSize, options = {}) {
  if (!pts || pts.length < 2 || !cellSize) return;
  const id = patternForColor(colorIndex);
  const ink = contrastInkForHex(strandHex);
  const width = Math.max(1.6, cellSize * 0.055);
  const spacing = Math.max(10, cellSize * 0.42);
  const startOff = spacing * 0.5;
  const halo = options.lightTheme ? 'rgba(20,24,36,0.22)' : 'rgba(0,0,0,0.34)';

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawRawPath = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  };

  if (id === 'solid-spine') {
    drawRawPath();
    ctx.strokeStyle = halo;
    ctx.lineWidth = width * 1.9;
    ctx.stroke();
    drawRawPath();
    ctx.strokeStyle = ink;
    ctx.lineWidth = width * 1.15;
    ctx.stroke();
  } else if (id === 'dash-long') {
    drawRawPath();
    ctx.setLineDash([cellSize * 0.28, cellSize * 0.2]);
    ctx.strokeStyle = ink;
    ctx.lineWidth = width * 1.25;
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (id === 'dash-dot') {
    drawRawPath();
    ctx.setLineDash([cellSize * 0.24, cellSize * 0.14, cellSize * 0.04, cellSize * 0.14]);
    ctx.strokeStyle = ink;
    ctx.lineWidth = width * 1.25;
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (id === 'double-rail') {
    const off = cellSize * 0.11;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i];
        const seg = Math.hypot(x1 - x0, y1 - y0);
        if (seg < 0.001) continue;
        const nx = (-(y1 - y0) / seg) * off * side;
        const ny = ((x1 - x0) / seg) * off * side;
        ctx.moveTo(x0 + nx, y0 + ny);
        ctx.lineTo(x1 + nx, y1 + ny);
      }
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.2, width * 0.8);
      ctx.stroke();
    }
  } else if (id === 'zigzag') {
    const samples = samplePolyline(pts, Math.max(6, cellSize * 0.18), 0);
    if (samples.length >= 2) {
      const amp = cellSize * 0.095;
      ctx.beginPath();
      samples.forEach((s, i) => {
        const dir = i % 2 === 0 ? 1 : -1;
        const zx = s.x - Math.sin(s.angle) * amp * dir;
        const zy = s.y + Math.cos(s.angle) * amp * dir;
        if (i === 0) ctx.moveTo(zx, zy);
        else ctx.lineTo(zx, zy);
      });
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1.3, width * 0.9);
      ctx.stroke();
    }
  } else {
    // Motif-based stamps anchored along cumulative arc-length.
    const samples = samplePolyline(pts, spacing, startOff);
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.lineWidth = Math.max(1.4, width * 0.95);
    const r = Math.max(2.6, cellSize * 0.082);

    for (const s of samples) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      if (id === 'dots') {
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.92, 0, TAU);
        ctx.fill();
      } else if (id === 'rings') {
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.95, 0, TAU);
        ctx.stroke();
      } else if (id === 'chevrons') {
        ctx.beginPath();
        ctx.moveTo(-r * 0.75, -r * 0.95);
        ctx.lineTo(r * 0.65, 0);
        ctx.lineTo(-r * 0.75, r * 0.95);
        ctx.stroke();
      } else if (id === 'diamonds') {
        ctx.beginPath();
        ctx.moveTo(r * 1.1, 0);
        ctx.lineTo(0, r * 0.85);
        ctx.lineTo(-r * 1.1, 0);
        ctx.lineTo(0, -r * 0.85);
        ctx.closePath();
        ctx.fill();
      } else if (id === 'crosshatch') {
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.05);
        ctx.lineTo(0, r * 1.05);
        ctx.stroke();
      } else if (id === 'double-tick') {
        ctx.beginPath();
        ctx.moveTo(-r * 0.45, -r * 0.95);
        ctx.lineTo(-r * 0.45, r * 0.95);
        ctx.moveTo(r * 0.45, -r * 0.95);
        ctx.lineTo(r * 0.45, r * 0.95);
        ctx.stroke();
      } else if (id === 'squares') {
        ctx.fillRect(-r * 0.78, -r * 0.78, r * 1.56, r * 1.56);
      }
      ctx.restore();
    }
  }

  ctx.restore();
}

/**
 * Distinct endpoint ring cue so start vs. end dots are distinguishable even
 * without color in Color Accessibility Mode.
 */
export function drawEndpointCue(ctx, cx, cy, radius, isStart, strandHex, themeGold) {
  const outer = radius + Math.max(2.6, radius * 0.24);
  ctx.save();
  ctx.strokeStyle = contrastInkForHex(strandHex) === '#141824' ? themeGold : 'rgba(255,255,255,0.88)';
  ctx.lineWidth = Math.max(1.4, radius * 0.14);
  if (!isStart) ctx.setLineDash([Math.max(3, outer * 0.28), Math.max(2.2, outer * 0.18)]);
  ctx.beginPath();
  ctx.arc(cx, cy, outer, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

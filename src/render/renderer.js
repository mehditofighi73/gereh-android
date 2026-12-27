import { STRAND_COLORS } from './theme.js';
import { drawSymbol } from './symbols.js';
import { drawStrandPattern, drawEndpointCue } from './patterns.js';
import { partnerColorOf } from '../core/symmetry.js';

const TAU = Math.PI * 2;

export function computeBoardSize(rect) {
  const w = Number(rect?.width) || 0;
  const h = Number(rect?.height) || 0;
  if (w <= 0 || h <= 0) return 200;
  return Math.max(1, Math.min(w, h));
}

function canonicalColorFor(state, c) {
  const sym = state?.symmetry;
  if (!sym) return c;
  const partner = partnerColorOf(sym, c);
  return partner >= 0 ? Math.min(c, partner) : c;
}

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/** Eight-pointed girih star used for the carved wall cells. */
function starPath(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const rad = i % 2 === 0 ? r : r * 0.44;
    const a = (i / 16) * TAU - Math.PI / 2;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function lerp(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let layout = { cell: 0, ox: 0, oy: 0, size: 0, w: 0, h: 0, dpr: 1 };
  let particles = [];
  let ripples = [];
  let shake = 0;
  let victoryWave = -1;
  let explicitReducedMotion = null;
  const reducedMotion = () => {
    if (typeof explicitReducedMotion === 'boolean') return explicitReducedMotion;
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  };
  const motes = Array.from({ length: 14 }, (_, i) => ({
    x: (i * 0.6180339) % 1,
    y: ((i * 0.381966) + 0.17) % 1,
    r: 0.7 + (i % 3) * 0.55,
    speed: 0.008 + (i % 4) * 0.004,
    phase: i * 1.13,
  }));

  function resize(level) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const wrap = canvas.parentElement;
    const rect = wrap.getBoundingClientRect();
    const avail = computeBoardSize(rect);
    canvas.width = Math.round(avail * dpr);
    canvas.height = Math.round(avail * dpr);
    canvas.style.width = avail + 'px';
    canvas.style.height = avail + 'px';
    const cell = avail / Math.max(level.w, level.h);
    layout = {
      cell,
      size: avail,
      ox: (avail - cell * level.w) / 2,
      oy: (avail - cell * level.h) / 2,
      w: level.w,
      h: level.h,
      dpr,
    };
  }

  function centerOf(cell) {
    const x = cell % layout.w;
    const y = Math.floor(cell / layout.w);
    return [layout.ox + (x + 0.5) * layout.cell, layout.oy + (y + 0.5) * layout.cell];
  }

  function cellAt(px, py) {
    const x = Math.floor((px - layout.ox) / layout.cell);
    const y = Math.floor((py - layout.oy) / layout.cell);
    if (x < 0 || y < 0 || x >= layout.w || y >= layout.h) return -1;
    return y * layout.w + x;
  }

  function strokeStrand(cells, color, width, opts = {}) {
    if (!cells || cells.length === 0) return;
    const pts = cells.map(centerOf);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    if (pts.length === 1) {
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[0][0] + 0.01, pts[0][1]);
    } else {
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i];
        const r = Math.min(layout.cell * 0.46, dist(pts[i - 1], p) / 2, dist(p, pts[i + 1]) / 2);
        const a = lerp(p, pts[i - 1], r / Math.max(dist(p, pts[i - 1]), 0.001));
        const b = lerp(p, pts[i + 1], r / Math.max(dist(p, pts[i + 1]), 0.001));
        ctx.lineTo(a[0], a[1]);
        ctx.quadraticCurveTo(p[0], p[1], b[0], b[1]);
      }
      ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    }
    if (opts.glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = layout.cell * 0.5;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (opts.dash) ctx.setLineDash([layout.cell * 0.22, layout.cell * 0.18]);
    ctx.stroke();
    if (opts.dash) ctx.setLineDash([]);
    ctx.restore();
  }

  function drawBackground(theme, t) {
    const g = ctx.createRadialGradient(
      layout.size * 0.5,
      layout.size * 0.42,
      layout.size * 0.05,
      layout.size * 0.5,
      layout.size * 0.5,
      layout.size * 0.78
    );
    g.addColorStop(0, theme.bg1);
    g.addColorStop(1, theme.bg0);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, layout.size, layout.size);

    if (!reducedMotion()) {
      ctx.save();
      for (const m of motes) {
        const px = ((m.x + Math.sin(t / 6500 + m.phase) * 0.03) % 1) * layout.size;
        const py = (((m.y - (t * m.speed) / 1000) % 1) + 1) % 1 * layout.size;
        const alpha = 0.07 + 0.07 * (0.5 + 0.5 * Math.sin(t / 1400 + m.phase));
        ctx.globalAlpha = alpha;
        ctx.fillStyle = theme.gold;
        ctx.beginPath();
        ctx.arc(px, py, m.r, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawVictoryRays(theme, t) {
    if (victoryWave < 0 || reducedMotion()) return;
    const cx = layout.size / 2;
    const cy = layout.size / 2;
    const fade = victoryWave < 0.3 ? victoryWave / 0.3 : Math.max(0, 1 - (victoryWave - 0.3) / 1.0);
    if (fade <= 0.01) return;
    const rayCount = 12;
    const rot = t / 5200;
    const maxR = layout.size * 0.72;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    for (let i = 0; i < rayCount; i++) {
      const a0 = (i / rayCount) * TAU;
      const spread = (TAU / rayCount) * 0.24;
      const grad = ctx.createRadialGradient(0, 0, layout.size * 0.06, 0, 0, maxR);
      grad.addColorStop(0, theme.gold);
      grad.addColorStop(1, 'rgba(224,161,60,0)');
      ctx.globalAlpha = fade * 0.16;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, maxR, a0 - spread, a0 + spread);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = fade * 0.32;
    ctx.strokeStyle = theme.gold;
    ctx.lineWidth = Math.max(1.5, layout.cell * 0.04);
    ctx.beginPath();
    ctx.arc(0, 0, layout.size * (0.14 + victoryWave * 0.44), 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  function drawBoardFrame(theme) {
    const pad = layout.cell * 0.12;
    roundRect(
      ctx,
      layout.ox - pad,
      layout.oy - pad,
      layout.w * layout.cell + pad * 2,
      layout.h * layout.cell + pad * 2,
      layout.cell * 0.36
    );
    ctx.fillStyle = theme.boardBg;
    ctx.fill();
    ctx.strokeStyle = theme.boardEdge;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawBoardOrnament(ornament) {
    const tints = { 'ornament-gold': '#e0b65a', 'ornament-turquoise': '#2fb8a6' };
    const isPrismatic = ornament === 'ornament-prismatic';
    if (!tints[ornament] && !isPrismatic) return;
    const pad = layout.cell * 0.12;
    const x0 = layout.ox - pad * 0.35;
    const y0 = layout.oy - pad * 0.35;
    const x1 = layout.ox + layout.w * layout.cell + pad * 0.35;
    const y1 = layout.oy + layout.h * layout.cell + pad * 0.35;
    const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

    ctx.save();
    ctx.globalAlpha = 0.88;
    if (isPrismatic) {
      const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
      gradient.addColorStop(0, '#9b5de5');
      gradient.addColorStop(0.5, '#f15bb5');
      gradient.addColorStop(1, '#00b4d8');
      ctx.strokeStyle = gradient;
      ctx.fillStyle = gradient;
    } else {
      ctx.strokeStyle = tints[ornament];
      ctx.fillStyle = tints[ornament];
    }
    ctx.lineWidth = Math.max(1.2, layout.cell * 0.018);
    for (const [x, y] of corners) {
      starPath(ctx, x, y, layout.cell * 0.095);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, layout.cell * 0.025, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawCells(state, theme, t) {
    const { cell } = layout;
    const waveActive = victoryWave >= 0 && !reducedMotion();
    for (let i = 0; i < layout.w * layout.h; i++) {
      const gx = i % layout.w;
      const gy = Math.floor(i / layout.w);
      const [cx, cy] = centerOf(i);
      if (state.walls[i]) {
        const s = cell * 0.86;
        const x = cx - s / 2;
        const y = cy - s / 2;
        // subtle drop shadow for ceramic tile depth
        roundRect(ctx, x, y + Math.max(1.5, cell * 0.03), s, s, cell * 0.14);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fill();

        roundRect(ctx, x, y, s, s, cell * 0.14);
        ctx.fillStyle = theme.wall;
        ctx.fill();
        // top specular bevel highlight
        const bevel = ctx.createLinearGradient(x, y, x, y + s);
        bevel.addColorStop(0, 'rgba(255,255,255,0.10)');
        bevel.addColorStop(0.45, 'rgba(255,255,255,0.0)');
        bevel.addColorStop(1, 'rgba(0,0,0,0.18)');
        ctx.fillStyle = bevel;
        ctx.fill();
        ctx.strokeStyle = theme.wallEdge;
        ctx.lineWidth = 1.15;
        ctx.stroke();

        starPath(ctx, cx, cy, cell * 0.25);
        ctx.strokeStyle = theme.wallInk;
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, cell * 0.045, 0, TAU);
        ctx.fillStyle = theme.wallInk;
        ctx.fill();
      } else if (state.occupancy[i] < 0) {
        const s = cell * 0.82;
        roundRect(ctx, cx - s / 2, cy - s / 2, s, s, cell * 0.16);
        ctx.fillStyle = theme.socket;
        ctx.fill();
        ctx.strokeStyle = theme.socketEdge;
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (waveActive) {
        const diag = (gx + gy) / Math.max(1, layout.w + layout.h - 2);
        const distWave = Math.abs(diag - victoryWave);
        if (distWave < 0.22) {
          const glow = (1 - distWave / 0.22) * 0.28;
          const s = cell * 0.86;
          ctx.save();
          ctx.globalAlpha = glow;
          roundRect(ctx, cx - s / 2, cy - s / 2, s, s, cell * 0.16);
          ctx.fillStyle = theme.gold;
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  // Bridge cells («پل زیر و رو»): a gilded arch frame over the crossing
  // so the player can see where two strands may pass over/under.
  function drawBridges(state, theme) {
    if (!state.bridgeCells || !state.bridgeCells.length) return;
    const { cell } = layout;
    ctx.save();
    for (const i of state.bridgeCells) {
      const [cx, cy] = centerOf(i);
      const s = cell * 0.92;
      roundRect(ctx, cx - s / 2, cy - s / 2, s, s, cell * 0.18);
      ctx.strokeStyle = theme.gold;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = Math.max(1.6, cell * 0.05);
      ctx.stroke();
      // Arch: semicircle suggesting the overpass.
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.arc(cx, cy + cell * 0.16, cell * 0.3, Math.PI, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - cell * 0.3, cy + cell * 0.16);
      ctx.lineTo(cx - cell * 0.3, cy + cell * 0.34);
      ctx.moveTo(cx + cell * 0.3, cy + cell * 0.16);
      ctx.lineTo(cx + cell * 0.3, cy + cell * 0.34);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawStrands(state, theme, t, colorblind = false) {
    const { cell } = layout;
    const isLight = theme.ink === '#23201a';
    for (let c = 0; c < state.colors; c++) {
      const strand = state.strands[c];
      if (!strand || strand.length === 0) continue;
      const visualC = canonicalColorFor(state, c);
      const color = STRAND_COLORS[visualC % STRAND_COLORS.length];
      const prefill = state.prefill[c] || [];
      const prefillLen = prefill.length;
      const complete = strandHasAllDots(state, c);

      // soft shadow underneath gives the ribbons depth (stronger outer contrast halo in colorblind mode)
      if (colorblind) {
        strokeStrand(strand, isLight ? 'rgba(20,24,36,0.45)' : 'rgba(0,0,0,0.52)', cell * 0.54);
      } else {
        strokeStrand(strand, 'rgba(0,0,0,0.35)', cell * 0.5);
        strokeStrand(strand, 'rgba(0,0,0,0.22)', cell * 0.44);
      }

      if (prefillLen && strand.length > prefillLen) {
        // gilded inlay: the first tiles are already laid for the player
        strokeStrand(strand.slice(0, prefillLen), theme.gold, cell * 0.38, { glow: true });
        strokeStrand(strand.slice(prefillLen - 1), color, cell * 0.38, { glow: complete });
      } else {
        strokeStrand(strand, color, cell * 0.38, { glow: complete });
      }

      if (colorblind && strand.length >= 2) {
        drawStrandPattern(ctx, strand.map(centerOf), visualC, color, cell, { lightTheme: isLight });
      } else {
        // thread highlight down the middle of the ribbon (drawn above glow so it stays crisp)
        strokeStrand(strand, complete ? 'rgba(255,255,255,0.48)' : 'rgba(255,255,255,0.2)', cell * 0.09);
      }

      // traveling silk glint along completed strands
      if (complete && strand.length >= 2 && !reducedMotion() && !colorblind) {
        const prog = ((t / 2200) + c * 0.23) % 1;
        const pos = prog * (strand.length - 1);
        const i0 = Math.floor(pos);
        const i1 = Math.min(strand.length - 1, i0 + 1);
        const [gx, gy] = lerp(centerOf(strand[i0]), centerOf(strand[i1]), pos - i0);
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = '#ffffff';
        ctx.shadowBlur = cell * 0.25;
        ctx.beginPath();
        ctx.arc(gx, gy, cell * 0.075, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      if (state.pending && state.pending.color === c && strand.length > 0) {
        const [tx, ty] = centerOf(strand[strand.length - 1]);
        const pulse = 0.5 + 0.5 * Math.sin(t / 180);
        ctx.save();
        ctx.beginPath();
        ctx.arc(tx, ty, cell * (0.28 + pulse * 0.055), 0, TAU);
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.42 + pulse * 0.35;
        ctx.lineWidth = Math.max(1.5, cell * 0.045);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function strandHasAllDots(state, color) {
    const set = new Set(state.strands[color]);
    return state.dotCells[color].every((d) => set.has(d));
  }

  function drawDots(state, theme, t, symbols = false, colorblind = false) {
    const { cell } = layout;
    const showSymbols = symbols || colorblind;
    for (let c = 0; c < state.colors; c++) {
      const visualC = canonicalColorFor(state, c);
      const color = STRAND_COLORS[visualC % STRAND_COLORS.length];
      const complete = strandHasAllDots(state, c);
      state.dotCells[c].forEach((dot, dotIndex) => {
        const [cx, cy] = centerOf(dot);
        const pulse = complete ? 1 : 1 + Math.sin(t / 420 + dot) * 0.04;
        const r = cell * (showSymbols ? 0.235 : 0.205) * pulse;
        if (colorblind) {
          drawEndpointCue(ctx, cx, cy, r, dotIndex === 0, color, theme.gold);
        } else if (complete) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, r + Math.max(3, cell * 0.075), 0, TAU);
          ctx.strokeStyle = theme.gold;
          ctx.globalAlpha = 0.55;
          ctx.lineWidth = Math.max(1.2, cell * 0.025);
          ctx.stroke();
          ctx.restore();
        }
        ctx.save();
        ctx.shadowColor = color;
        ctx.shadowBlur = cell * (complete ? 0.6 : 0.42);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TAU);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TAU);
        ctx.strokeStyle = theme.gold;
        ctx.lineWidth = Math.max(1.4, cell * 0.042);
        ctx.stroke();
        if (showSymbols) {
          drawSymbol(ctx, visualC, cx, cy, r * 0.56);
        } else {
          ctx.beginPath();
          ctx.arc(cx, cy, r * 0.36, 0, TAU);
          ctx.fillStyle = 'rgba(255,255,255,0.5)';
          ctx.fill();
        }
      });
    }
  }

  function drawHint(hint, theme, t) {
    if (!hint) return;
    const cells = Array.isArray(hint.cells) ? hint.cells : [hint.cell];
    const validCells = cells.filter((cell) => Number.isInteger(cell) && cell >= 0 && cell < layout.w * layout.h);
    if (!validCells.length) return;
    ctx.save();
    // A conflict hint outlines cells the player already drew, so it is dashed to read as "rethink this".
    if (hint.kind === 'conflict') ctx.setLineDash([layout.cell * 0.14, layout.cell * 0.1]);
    validCells.forEach((cell, index) => {
      const [cx, cy] = centerOf(cell);
      const pulse = 0.5 + 0.5 * Math.sin(t / 220 + index * 0.7);
      ctx.beginPath();
      ctx.arc(cx, cy, layout.cell * (0.3 + pulse * 0.14), 0, TAU);
      ctx.strokeStyle = theme.gold;
      ctx.globalAlpha = 0.35 + pulse * 0.55;
      ctx.lineWidth = Math.max(2, layout.cell * 0.07);
      ctx.stroke();
    });
    ctx.restore();
  }

  function drawMirrorAxis(state, theme) {
    const sym = state?.symmetry;
    if (!sym) return;
    const { cell, ox, oy, w, h } = layout;
    const pad = cell * 0.16;
    const isVert = sym.axis === 'vertical';
    const x1 = isVert ? ox + (sym.position + 0.5) * cell : ox - pad;
    const y1 = isVert ? oy - pad : oy + (sym.position + 0.5) * cell;
    const x2 = isVert ? x1 : ox + w * cell + pad;
    const y2 = isVert ? oy + h * cell + pad : y1;

    ctx.save();
    // Subtle luminous band so the axis is unmistakably legible on all themes without overpowering the board.
    ctx.strokeStyle = theme.gold;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = Math.max(6, cell * 0.12);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.globalAlpha = 0.88;
    ctx.lineWidth = Math.max(1.6, cell * 0.036);
    ctx.setLineDash([cell * 0.14, cell * 0.1]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);

    const dm = Math.max(4, cell * 0.095);
    ctx.fillStyle = theme.gold;
    for (const [ex, ey] of [[x1, y1], [x2, y2]]) {
      ctx.beginPath();
      ctx.moveTo(ex, ey - dm);
      ctx.lineTo(ex + dm, ey);
      ctx.lineTo(ex, ey + dm);
      ctx.lineTo(ex - dm, ey);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawSymmetryViolations(violations, t) {
    if (!Array.isArray(violations) || !violations.length) return;
    const { cell } = layout;
    const pulse = 0.5 + 0.5 * Math.sin(t / 190);
    ctx.save();
    ctx.strokeStyle = '#f08060';
    ctx.lineWidth = Math.max(2, cell * 0.055);
    ctx.setLineDash([cell * 0.11, cell * 0.08]);
    ctx.globalAlpha = 0.52 + pulse * 0.42;
    for (const cellIdx of violations) {
      if (!Number.isInteger(cellIdx) || cellIdx < 0 || cellIdx >= layout.w * layout.h) continue;
      const [cx, cy] = centerOf(cellIdx);
      const s = cell * 0.84;
      roundRect(ctx, cx - s / 2, cy - s / 2, s, s, cell * 0.18);
      ctx.stroke();
    }
    ctx.restore();
  }

  function spawnStrandBurst(state, colorIndex) {
    if (reducedMotion()) return;
    const color = STRAND_COLORS[canonicalColorFor(state, colorIndex) % STRAND_COLORS.length];
    const dots = state.dotCells[colorIndex] || [];
    for (const dot of dots) {
      const [cx, cy] = centerOf(dot);
      ripples.push({ x: cx, y: cy, r: layout.cell * 0.22, life: 1, color });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + Math.random() * 0.5;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(a) * (0.55 + Math.random() * 0.9),
          vy: Math.sin(a) * (0.55 + Math.random() * 0.9) - 0.15,
          life: 0.78,
          color,
          size: layout.cell * (0.032 + Math.random() * 0.035),
        });
      }
    }
  }

  function bump(strength = 1) {
    if (reducedMotion()) return;
    shake = Math.min(1, Math.max(shake, strength));
  }

  function spawnParticles(state) {
    victoryWave = 0;
    if (reducedMotion()) return;
    particles = [];
    for (let c = 0; c < state.colors; c++) {
      for (const dot of state.dotCells[c]) {
        const [cx, cy] = centerOf(dot);
        const color = STRAND_COLORS[canonicalColorFor(state, c) % STRAND_COLORS.length];
        ripples.push({ x: cx, y: cy, r: layout.cell * 0.2, life: 1, color });
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU + c;
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(a) * (0.8 + Math.random() * 1.6),
            vy: Math.sin(a) * (0.8 + Math.random() * 1.6) - 0.55,
            life: 1.05,
            color: i % 3 === 0 ? '#e8b23c' : color,
            size: layout.cell * (0.04 + Math.random() * 0.055),
          });
        }
      }
    }
  }

  function drawRipples(dt) {
    if (!ripples.length) return;
    ctx.save();
    for (const rp of ripples) {
      rp.r += layout.cell * dt * 2.1;
      rp.life -= dt * 1.9;
      if (rp.life <= 0) continue;
      ctx.globalAlpha = Math.max(0, rp.life * 0.75);
      ctx.strokeStyle = rp.color;
      ctx.lineWidth = Math.max(1.5, layout.cell * 0.045 * rp.life);
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
    ripples = ripples.filter((rp) => rp.life > 0);
  }

  function drawParticles(dt) {
    if (!particles.length) return;
    ctx.save();
    for (const p of particles) {
      p.x += p.vx * dt * 60;
      p.y += p.vy * dt * 60;
      p.vy += 0.038 * dt * 60;
      p.life -= dt * 1.05;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TAU);
      ctx.fillStyle = p.color;
      ctx.fill();
    }
    ctx.restore();
    particles = particles.filter((p) => p.life > 0);
  }

  function draw(state, theme, opts = {}) {
    explicitReducedMotion = typeof opts.reducedMotion === 'boolean' ? opts.reducedMotion : null;
    const t = opts.time || 0;
    const dt = opts.dt || 0;
    if (victoryWave >= 0) {
      victoryWave += dt * 1.15;
      if (victoryWave > 1.3) victoryWave = -1;
    }
    let sx = 0;
    let sy = 0;
    if (shake > 0.01) {
      sx = Math.sin(t * 0.09) * 3.5 * shake;
      sy = Math.cos(t * 0.11) * 2 * shake;
      shake = Math.max(0, shake - dt * 5.2);
    }
    ctx.setTransform(layout.dpr, 0, 0, layout.dpr, sx * layout.dpr, sy * layout.dpr);
    ctx.clearRect(-8, -8, layout.size + 16, layout.size + 16);
    drawBackground(theme, t);
    drawVictoryRays(theme, t);
    drawBoardFrame(theme);
    drawBoardOrnament(opts.ornament);
    drawCells(state, theme, t);
    drawMirrorAxis(state, theme);
    drawStrands(state, theme, t, opts.colorblind === true);
    drawBridges(state, theme);
    drawDots(state, theme, t, opts.symbols === true, opts.colorblind === true);
    drawSymmetryViolations(opts.symmetryViolations, t);
    drawHint(opts.hint, theme, t);
    drawRipples(dt);
    drawParticles(dt);
  }

  return { resize, draw, centerOf, cellAt, spawnParticles, spawnStrandBurst, bump, get layout() { return layout; } };
}

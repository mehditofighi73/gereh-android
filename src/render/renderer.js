import { STRAND_COLORS } from './theme.js';
import { drawSymbol } from './symbols.js';

const TAU = Math.PI * 2;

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

  function resize(level) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const wrap = canvas.parentElement;
    const rect = wrap.getBoundingClientRect();
    const avail = Math.max(200, Math.min(rect.width, rect.height));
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

  function drawCells(state, theme) {
    const { cell } = layout;
    for (let i = 0; i < layout.w * layout.h; i++) {
      if (state.walls[i]) {
        const [cx, cy] = centerOf(i);
        const s = cell * 0.86;
        roundRect(ctx, cx - s / 2, cy - s / 2, s, s, cell * 0.14);
        ctx.fillStyle = theme.wall;
        ctx.fill();
        ctx.strokeStyle = theme.wallEdge;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        starPath(ctx, cx, cy, cell * 0.26);
        ctx.strokeStyle = theme.wallInk;
        ctx.lineWidth = 1.3;
        ctx.stroke();
      } else if (state.occupancy[i] < 0) {
        const [cx, cy] = centerOf(i);
        const s = cell * 0.82;
        roundRect(ctx, cx - s / 2, cy - s / 2, s, s, cell * 0.16);
        ctx.fillStyle = theme.socket;
        ctx.fill();
        ctx.strokeStyle = theme.socketEdge;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  function drawStrands(state, theme, t) {
    const { cell } = layout;
    for (let c = 0; c < state.colors; c++) {
      const strand = state.strands[c];
      if (!strand || strand.length === 0) continue;
      const color = STRAND_COLORS[c % STRAND_COLORS.length];
      const prefill = state.prefill[c] || [];
      const prefillLen = prefill.length;
      const complete = strandHasAllDots(state, c);

      // soft shadow underneath gives the ribbons depth
      strokeStrand(strand, 'rgba(0,0,0,0.35)', cell * 0.5);
      strokeStrand(strand, 'rgba(0,0,0,0.22)', cell * 0.44);

      if (prefillLen && strand.length > prefillLen) {
        // gilded inlay: the first tiles are already laid for the player
        strokeStrand(strand.slice(0, prefillLen), theme.gold, cell * 0.38, { glow: true });
        strokeStrand(strand.slice(prefillLen), color, cell * 0.38);
      } else {
        strokeStrand(strand, color, cell * 0.38);
      }

      // thread highlight down the middle of the ribbon
      strokeStrand(strand, complete ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.2)', cell * 0.09);

      if (complete) {
        strokeStrand(strand, color, cell * 0.38, { glow: true });
      }
    }
  }

  function strandHasAllDots(state, color) {
    const set = new Set(state.strands[color]);
    return state.dotCells[color].every((d) => set.has(d));
  }

  function drawDots(state, theme, t, symbols = false) {
    const { cell } = layout;
    for (let c = 0; c < state.colors; c++) {
      const color = STRAND_COLORS[c % STRAND_COLORS.length];
      for (const dot of state.dotCells[c]) {
        const [cx, cy] = centerOf(dot);
        const pulse = 1 + Math.sin(t / 420 + dot) * 0.04;
        const r = cell * (symbols ? 0.235 : 0.205) * pulse;
        ctx.save();
        ctx.shadowColor = color;
        ctx.shadowBlur = cell * 0.45;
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
        if (symbols) {
          drawSymbol(ctx, c, cx, cy, r * 0.56);
        } else {
          ctx.beginPath();
          ctx.arc(cx, cy, r * 0.36, 0, TAU);
          ctx.fillStyle = 'rgba(255,255,255,0.5)';
          ctx.fill();
        }
      }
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

  function spawnParticles(state) {
    particles = [];
    for (let c = 0; c < state.colors; c++) {
      for (const dot of state.dotCells[c]) {
        const [cx, cy] = centerOf(dot);
        const color = STRAND_COLORS[c % STRAND_COLORS.length];
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU + c;
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(a) * (0.6 + Math.random() * 1.4),
            vy: Math.sin(a) * (0.6 + Math.random() * 1.4) - 0.4,
            life: 1,
            color,
            size: layout.cell * (0.04 + Math.random() * 0.05),
          });
        }
      }
    }
  }

  function drawParticles(dt) {
    if (!particles.length) return;
    ctx.save();
    for (const p of particles) {
      p.x += p.vx * dt * 60;
      p.y += p.vy * dt * 60;
      p.vy += 0.035 * dt * 60;
      p.life -= dt * 1.1;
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
    const t = opts.time || 0;
    ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
    ctx.clearRect(0, 0, layout.size, layout.size);
    drawBackground(theme, t);
    drawBoardFrame(theme);
    drawBoardOrnament(opts.ornament);
    drawCells(state, theme);
    drawStrands(state, theme, t);
    drawDots(state, theme, t, opts.symbols === true);
    drawHint(opts.hint, theme, t);
    drawParticles(opts.dt || 0);
  }

  return { resize, draw, centerOf, cellAt, spawnParticles, get layout() { return layout; } };
}

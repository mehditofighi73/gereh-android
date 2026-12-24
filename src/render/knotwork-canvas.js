// High-performance interactive Pan/Zoom Canvas renderer for Infinite Persian Knotwork.
// Uses viewport frustum culling so even hundreds of tiles render smoothly on mid-range phones.

import { KNOTWORK_TILES, getConnectedEdges, getKnotworkPalette } from '../core/knotwork.js';

const TAU = Math.PI * 2;
const TILE_SIZE = 108;

function drawStarPolygon(ctx, cx, cy, outerR, innerR, points, rot = 0) {
  ctx.beginPath();
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const a = (i / total) * TAU + rot - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawTileMotif(ctx, tile, cx, cy, size, opts) {
  const { pal, lineStyle, density, edges, alpha = 1, scale = 1, reducedMotion = false, highlight = false, time = 0 } = opts;
  const half = size / 2;
  const inner = size * 0.42;

  ctx.save();
  ctx.translate(cx, cy);
  if (scale !== 1) ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;

  // Flush glazed ceramic base — zero gaps between neighboring tiles.
  ctx.fillStyle = pal.tile;
  ctx.fillRect(-half, -half, size + 0.5, size + 0.5);

  // Subtle tile bevel & ceramic specular sheen
  if (density >= 2) {
    const g = ctx.createRadialGradient(0, -half * 0.25, size * 0.05, 0, 0, half * 1.25);
    g.addColorStop(0, 'rgba(255,255,255,0.09)');
    g.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = g;
    ctx.fillRect(-half, -half, size, size);
  }

  // Hairline tile edge seam
  ctx.strokeStyle = pal.accent;
  ctx.globalAlpha = alpha * (highlight ? 0.85 : 0.22);
  ctx.lineWidth = highlight ? 2 : 0.9;
  ctx.strokeRect(-half + 0.5, -half + 0.5, size - 1, size - 1);
  ctx.globalAlpha = alpha;

  // Seamless strapwork edge bridges connecting directly to unlocked orthogonal neighbors.
  const bridgeColor = lineStyle === 'minimal' ? pal.secondary : pal.accent;
  const bridgeW = lineStyle === 'ribbon' ? 6 : lineStyle === 'filigree' ? 2.4 : 1.4;
  ctx.strokeStyle = bridgeColor;
  ctx.lineWidth = bridgeW;
  ctx.lineCap = 'round';
  const ports = [
    { on: edges.right, x1: inner * 0.68, y1: 0, x2: half + 1, y2: 0 },
    { on: edges.left, x1: -inner * 0.68, y1: 0, x2: -half - 1, y2: 0 },
    { on: edges.up, x1: 0, y1: -inner * 0.68, x2: 0, y2: -half - 1 },
    { on: edges.down, x1: 0, y1: inner * 0.68, x2: 0, y2: half + 1 },
  ];
  for (const p of ports) {
    if (!p.on) continue;
    ctx.globalAlpha = alpha * (lineStyle === 'ribbon' ? 0.55 : 0.72);
    ctx.beginPath();
    ctx.moveTo(p.x1, p.y1);
    ctx.lineTo(p.x2, p.y2);
    ctx.stroke();
    // Corner diamond rivet right on the shared boundary
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.arc((p.x2 + Math.sign(p.x2) * 0) * 0.99, (p.y2) * 0.99, lineStyle === 'ribbon' ? 3.5 : 2.1, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = alpha;

  // Motif-specific geometric artistry
  const rot = tile.rotation + (!reducedMotion && tile.rarity === 'master' ? Math.sin(time / 4000 + tile.index) * 0.04 : 0);
  const strokeW = lineStyle === 'ribbon' ? 3.2 : lineStyle === 'filigree' ? 1.5 : 1.1;

  if (tile.motif === 'shamsa' || tile.motif === 'monument') {
    // Outer rosette polygon
    drawStarPolygon(ctx, 0, 0, inner, inner * tile.innerRatio, tile.folds, rot);
    ctx.fillStyle = pal.primary;
    ctx.globalAlpha = alpha * (tile.motif === 'monument' ? 0.34 : 0.24);
    ctx.fill();
    ctx.globalAlpha = alpha * 0.92;
    ctx.strokeStyle = tile.rarity === 'master' ? pal.accent : pal.secondary;
    ctx.lineWidth = strokeW;
    ctx.lineJoin = 'round';
    ctx.stroke();

    if (density >= 2) {
      drawStarPolygon(ctx, 0, 0, inner * 0.68, inner * 0.32, Math.max(6, Math.round(tile.folds / 2) * 2), rot + Math.PI / tile.folds);
      ctx.fillStyle = pal.accent;
      ctx.globalAlpha = alpha * 0.24;
      ctx.fill();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = strokeW * 0.78;
      ctx.stroke();
    }
    if (density >= 3 && tile.motif === 'monument') {
      ctx.beginPath();
      ctx.arc(0, 0, inner * 0.92, 0, TAU);
      ctx.strokeStyle = pal.accent;
      ctx.globalAlpha = alpha * 0.45;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  } else if (tile.motif === 'star') {
    // Dual counter-rotated nested stars
    for (let layer = 0; layer < Math.min(density, 2); layer++) {
      const r = inner * (layer === 0 ? 0.96 : 0.62);
      const ir = r * (layer === 0 ? 0.44 : 0.5);
      drawStarPolygon(ctx, 0, 0, r, ir, tile.folds, rot + layer * (Math.PI / tile.folds));
      ctx.fillStyle = layer === 0 ? pal.primary : pal.accent;
      ctx.globalAlpha = alpha * (layer === 0 ? 0.28 : 0.22);
      ctx.fill();
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = layer === 0 ? pal.secondary : pal.accent;
      ctx.lineWidth = strokeW * (layer === 0 ? 1 : 0.8);
      ctx.stroke();
    }
    if (density >= 3) {
      ctx.beginPath();
      for (let i = 0; i < tile.folds; i++) {
        const a = (i / tile.folds) * TAU + rot;
        ctx.moveTo(Math.cos(a) * inner * 0.22, Math.sin(a) * inner * 0.22);
        ctx.lineTo(Math.cos(a) * inner * 0.96, Math.sin(a) * inner * 0.96);
      }
      ctx.strokeStyle = pal.accent;
      ctx.globalAlpha = alpha * 0.35;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  } else if (tile.motif === 'girih') {
    // Interlaced rotated squares & octagram strapwork
    const reps = density >= 3 ? 3 : 2;
    for (let k = 0; k < reps; k++) {
      ctx.save();
      ctx.rotate(rot + (k * Math.PI) / (reps * 2));
      const sq = inner * (1.28 - k * 0.14);
      ctx.strokeStyle = k === 0 ? pal.accent : pal.primary;
      ctx.lineWidth = strokeW * (k === 0 ? 1.1 : 0.9);
      ctx.globalAlpha = alpha * 0.88;
      ctx.strokeRect(-sq / 2, -sq / 2, sq, sq);
      ctx.restore();
    }
    if (density >= 2) {
      ctx.beginPath();
      ctx.arc(0, 0, inner * 0.36, 0, TAU);
      ctx.strokeStyle = pal.secondary;
      ctx.globalAlpha = alpha * 0.7;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
  } else {
    // Tilework tessellation: corner quarter-arcs + central lozenge
    ctx.strokeStyle = pal.primary;
    ctx.lineWidth = strokeW;
    ctx.globalAlpha = alpha * 0.88;
    const cornerR = half * 0.52;
    for (const [ox, oy] of [[-half, -half], [half, -half], [half, half], [-half, half]]) {
      ctx.beginPath();
      ctx.arc(ox, oy, cornerR, 0, TAU);
      ctx.stroke();
    }
    drawStarPolygon(ctx, 0, 0, inner * 0.65, inner * 0.34, 4, Math.PI / 4);
    ctx.fillStyle = pal.accent;
    ctx.globalAlpha = alpha * 0.25;
    ctx.fill();
    ctx.globalAlpha = alpha * 0.9;
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = strokeW * 0.85;
    ctx.stroke();
  }

  // Luminous heart pearl
  ctx.globalAlpha = alpha * 0.95;
  ctx.fillStyle = tile.rarity === 'master' ? pal.accent : pal.secondary;
  ctx.beginPath();
  ctx.arc(0, 0, density >= 2 ? 4.4 : 3.2, 0, TAU);
  ctx.fill();

  if (highlight) {
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 2.4;
    ctx.strokeRect(-half + 3, -half + 3, size - 6, size - 6);
  }

  ctx.restore();
}

function drawGhostSlot(ctx, tile, cx, cy, size, pal) {
  const half = size / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = pal.accent;
  ctx.globalAlpha = 0.24;
  ctx.setLineDash([5, 6]);
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-half + 6, -half + 6, size - 12, size - 12);
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(0, 0, 4, 0, TAU);
  ctx.fillStyle = pal.accent;
  ctx.globalAlpha = 0.26;
  ctx.fill();
  ctx.restore();
}

function drawBackground(ctx, w, h, bgId, pal) {
  if (bgId === 'parchment') {
    const g = ctx.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, Math.max(w, h) * 0.72);
    g.addColorStop(0, '#efe3c6');
    g.addColorStop(1, '#d9c59d');
    ctx.fillStyle = g;
  } else if (bgId === 'plaster') {
    const g = ctx.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, Math.max(w, h) * 0.72);
    g.addColorStop(0, '#2a2826');
    g.addColorStop(1, '#181615');
    ctx.fillStyle = g;
  } else if (bgId === 'night') {
    const g = ctx.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, Math.max(w, h) * 0.72);
    g.addColorStop(0, '#0e172a');
    g.addColorStop(1, '#040812');
    ctx.fillStyle = g;
  } else {
    const g = ctx.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, Math.max(w, h) * 0.72);
    g.addColorStop(0, pal.bg1);
    g.addColorStop(1, pal.bg0);
    ctx.fillStyle = g;
  }
  ctx.fillRect(0, 0, w, h);
}

function drawFrameOverlay(ctx, w, h, frameId, pal) {
  if (frameId === 'none') return;
  ctx.save();
  ctx.strokeStyle = pal.accent;
  if (frameId === 'hairline') {
    ctx.globalAlpha = 0.58;
    ctx.lineWidth = 2;
    ctx.strokeRect(12, 12, w - 24, h - 24);
  } else if (frameId === 'double') {
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1;
    ctx.strokeRect(18, 18, w - 36, h - 36);
  } else if (frameId === 'arch') {
    ctx.globalAlpha = 0.68;
    ctx.lineWidth = 2.4;
    const pad = 16;
    const cx = w / 2;
    ctx.beginPath();
    ctx.moveTo(pad, h - pad);
    ctx.lineTo(pad, h * 0.32);
    ctx.quadraticCurveTo(pad, pad * 2.2, cx, pad);
    ctx.quadraticCurveTo(w - pad, pad * 2.2, w - pad, h * 0.32);
    ctx.lineTo(w - pad, h - pad);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

export function createKnotworkCanvas(canvas, options = {}) {
  const ctx = canvas.getContext('2d');
  let width = 360;
  let height = 360;
  let dpr = 1;
  let camX = 0;
  let camY = 0;
  let zoom = 0.92;
  let targetZoom = 0.92;
  let raf = null;
  let running = false;
  let lastFrame = 0;
  let selectedTileId = null;
  let growthLimit = Infinity;
  let unlockAnim = { id: null, t: 1 };

  let prefs = {
    activePalette: 'turquoise',
    background: 'deep',
    lineStyle: 'filigree',
    density: 2,
    frame: 'hairline',
    reducedMotion: false,
  };
  let unlockedIds = ['kw-shamsa-01'];
  let catalog = KNOTWORK_TILES;
  let activePointers = new Map();
  let lastPan = null;
  let lastPinchDist = null;
  let pointerMoved = false;

  const onSelectTile = typeof options.onSelectTile === 'function' ? options.onSelectTile : null;

  function resize() {
    const parent = canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    width = Math.max(240, rect.width);
    height = Math.max(240, rect.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    render(performance.now());
  }

  function setData(data = {}) {
    if (Array.isArray(data.catalog)) catalog = data.catalog;
    if (Array.isArray(data.unlockedIds)) unlockedIds = data.unlockedIds;
    if (data.prefs) prefs = { ...prefs, ...data.prefs };
    render(performance.now());
  }

  function triggerUnlockAnim(tileId) {
    unlockAnim = { id: tileId, t: 0 };
  }

  function setGrowthLimit(limit) {
    growthLimit = Number.isFinite(limit) ? limit : Infinity;
    render(performance.now());
  }

  function fitView() {
    const set = new Set(unlockedIds);
    const active = catalog.filter((t) => set.has(t.id));
    if (!active.length) {
      camX = 0;
      camY = 0;
      zoom = targetZoom = 1;
      return;
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const t of active) {
      if (t.gx < minX) minX = t.gx;
      if (t.gx > maxX) maxX = t.gx;
      if (t.gy < minY) minY = t.gy;
      if (t.gy > maxY) maxY = t.gy;
    }
    camX = ((minX + maxX) / 2) * TILE_SIZE;
    camY = ((minY + maxY) / 2) * TILE_SIZE;
    const spanX = (maxX - minX + 2.1) * TILE_SIZE;
    const spanY = (maxY - minY + 2.1) * TILE_SIZE;
    const fit = Math.min(width / spanX, height / spanY);
    targetZoom = Math.max(0.42, Math.min(1.45, fit));
    if (prefs.reducedMotion) zoom = targetZoom;
  }

  function zoomBy(factor) {
    targetZoom = Math.max(0.35, Math.min(3.2, targetZoom * factor));
    if (prefs.reducedMotion) zoom = targetZoom;
  }

  function render(now = 0) {
    const pal = getKnotworkPalette(prefs.activePalette);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBackground(ctx, width, height, prefs.background, pal);

    const unlockedSet = new Set(unlockedIds.slice(0, growthLimit));
    const unlockedCoords = new Set();
    for (const tile of catalog) {
      if (unlockedSet.has(tile.id)) unlockedCoords.add(`${tile.gx},${tile.gy}`);
    }

    // Viewport frustum culling bounds in world coordinates
    const viewHalfW = width / (2 * zoom) + TILE_SIZE;
    const viewHalfH = height / (2 * zoom) + TILE_SIZE;

    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-camX, -camY);

    let drawnCount = 0;
    for (const tile of catalog) {
      const wx = tile.gx * TILE_SIZE;
      const wy = tile.gy * TILE_SIZE;
      if (Math.abs(wx - camX) > viewHalfW || Math.abs(wy - camY) > viewHalfH) continue;

      if (unlockedSet.has(tile.id)) {
        const edges = getConnectedEdges(tile, unlockedCoords);
        let scale = 1;
        let alpha = 1;
        if (unlockAnim.id === tile.id && unlockAnim.t < 1 && !prefs.reducedMotion) {
          const ease = 1 - Math.pow(1 - unlockAnim.t, 3);
          scale = 0.55 + ease * 0.45;
          alpha = ease;
        }
        drawTileMotif(ctx, tile, wx, wy, TILE_SIZE, {
          pal,
          lineStyle: prefs.lineStyle,
          density: prefs.density,
          edges,
          alpha,
          scale,
          reducedMotion: prefs.reducedMotion,
          highlight: tile.id === selectedTileId,
          time: now,
        });
        drawnCount++;
      } else if (growthLimit >= unlockedIds.length && tile.index <= unlockedIds.length + 2) {
        drawGhostSlot(ctx, tile, wx, wy, TILE_SIZE, pal);
      }
    }
    ctx.restore();

    drawFrameOverlay(ctx, width, height, prefs.frame, pal);
    return drawnCount;
  }

  function loop(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    if (Math.abs(targetZoom - zoom) > 0.001) {
      zoom += (targetZoom - zoom) * Math.min(1, dt * 10);
    }
    if (unlockAnim.t < 1) {
      unlockAnim.t = Math.min(1, unlockAnim.t + dt * 2.2);
    }
    render(now);
    raf = requestAnimationFrame(loop);
  }

  function start() {
    resize();
    if (running) return;
    running = true;
    lastFrame = performance.now();
    raf = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = null;
  }

  function pickTileAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left - width / 2;
    const sy = clientY - rect.top - height / 2;
    const wx = sx / zoom + camX;
    const wy = sy / zoom + camY;
    const gx = Math.round(wx / TILE_SIZE);
    const gy = Math.round(wy / TILE_SIZE);
    return catalog.find((t) => t.gx === gx && t.gy === gy) || null;
  }

  function handlePointerDown(e) {
    canvas.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pointerMoved = false;
    if (activePointers.size === 1) {
      lastPan = { x: e.clientX, y: e.clientY };
    } else if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  }

  function handlePointerMove(e) {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size === 1 && lastPan) {
      const dx = e.clientX - lastPan.x;
      const dy = e.clientY - lastPan.y;
      if (Math.hypot(dx, dy) > 2) pointerMoved = true;
      camX -= dx / zoom;
      camY -= dy / zoom;
      lastPan = { x: e.clientX, y: e.clientY };
    } else if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist && d > 10) {
        targetZoom = Math.max(0.35, Math.min(3.2, targetZoom * (d / lastPinchDist)));
        if (prefs.reducedMotion) zoom = targetZoom;
      }
      lastPinchDist = d;
      pointerMoved = true;
    }
  }

  function handlePointerUp(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) lastPinchDist = null;
    if (activePointers.size === 1) {
      const rem = [...activePointers.values()][0];
      lastPan = { x: rem.x, y: rem.y };
    } else {
      lastPan = null;
      if (!pointerMoved && onSelectTile) {
        const tile = pickTileAt(e.clientX, e.clientY);
        selectedTileId = tile ? tile.id : null;
        onSelectTile(tile, tile ? unlockedIds.includes(tile.id) : false);
      }
    }
  }

  function handlePointerCancel(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) lastPinchDist = null;
    if (activePointers.size === 1) {
      const rem = [...activePointers.values()][0];
      lastPan = { x: rem.x, y: rem.y };
    } else {
      lastPan = null;
    }
    pointerMoved = true;
  }

  function handleWheel(e) {
    e.preventDefault();
    zoomBy(e.deltaY < 0 ? 1.12 : 0.89);
  }

  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerup', handlePointerUp);
  canvas.addEventListener('pointercancel', handlePointerCancel);
  canvas.addEventListener('wheel', handleWheel, { passive: false });

  /**
   * Export a crisp, clean high-resolution PNG of the entire unlocked Knotwork artwork
   * with zero UI overlays, honoring the player's palette, line style, density, and frame.
   */
  function exportPng(exportSize = 1440) {
    const out = document.createElement('canvas');
    out.width = exportSize;
    out.height = exportSize;
    const g = out.getContext('2d');
    const pal = getKnotworkPalette(prefs.activePalette);
    drawBackground(g, exportSize, exportSize, prefs.background, pal);

    const unlockedSet = new Set(unlockedIds);
    const active = catalog.filter((t) => unlockedSet.has(t.id));
    if (active.length) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      const unlockedCoords = new Set();
      for (const t of active) {
        if (t.gx < minX) minX = t.gx;
        if (t.gx > maxX) maxX = t.gx;
        if (t.gy < minY) minY = t.gy;
        if (t.gy > maxY) maxY = t.gy;
        unlockedCoords.add(`${t.gx},${t.gy}`);
      }
      const span = Math.max(maxX - minX + 2.2, maxY - minY + 2.2) * TILE_SIZE;
      const scale = (exportSize * 0.88) / span;
      const cx = ((minX + maxX) / 2) * TILE_SIZE;
      const cy = ((minY + maxY) / 2) * TILE_SIZE;

      g.save();
      g.translate(exportSize / 2, exportSize / 2);
      g.scale(scale, scale);
      g.translate(-cx, -cy);
      for (const tile of active) {
        const edges = getConnectedEdges(tile, unlockedCoords);
        drawTileMotif(g, tile, tile.gx * TILE_SIZE, tile.gy * TILE_SIZE, TILE_SIZE, {
          pal,
          lineStyle: prefs.lineStyle,
          density: prefs.density,
          edges,
          alpha: 1,
          scale: 1,
          reducedMotion: true,
          highlight: false,
          time: 0,
        });
      }
      g.restore();
    }

    drawFrameOverlay(g, exportSize, exportSize, prefs.frame, pal);
    return out.toDataURL('image/png');
  }

  return {
    start,
    stop,
    resize,
    setData,
    fitView,
    zoomBy,
    setGrowthLimit,
    triggerUnlockAnim,
    render,
    exportPng,
    get camera() {
      return { x: camX, y: camY, zoom };
    },
  };
}

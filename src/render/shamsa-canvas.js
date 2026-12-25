import { mirrorPoints, buildInspirationStrokes, SHAMSA_PALETTES } from '../core/shamsa.js';

const TAU = Math.PI * 2;

export function createShamsaStudio(canvas, hooks = {}) {
  const ctx = canvas.getContext('2d');
  const layer = document.createElement('canvas');
  const layerCtx = layer.getContext('2d');

  let size = 320;
  let dpr = 1;
  let folds = 8;
  let paletteIndex = 0;
  let colorIndex = 0;
  let brush = 'silk';
  let spin = false;
  let showGuide = true;
  let rotation = 0;
  let strokes = [];
  let activeStroke = null;
  let sparkles = [];
  let motes = Array.from({ length: 18 }, (_, i) => ({
    x: (i * 0.6180339) % 1,
    y: (i * 0.381966 + 0.13) % 1,
    r: 0.7 + (i % 3) * 0.5,
    speed: 0.008 + (i % 5) * 0.003,
    phase: i * 1.37,
  }));
  let inspireQueue = [];
  let inspireCursor = 0;
  let inspireSeed = 1;
  let raf = null;
  let lastFrame = 0;
  let lastNoteAt = 0;
  let redrawLayerNeeded = true;

  // An explicit in-game preference takes precedence over the operating-system setting.
  let explicitReducedMotion = null;
  const reducedMotion = () => {
    if (typeof explicitReducedMotion === 'boolean') return explicitReducedMotion;
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  };

  const currentPalette = () => SHAMSA_PALETTES[paletteIndex] || SHAMSA_PALETTES[0];
  const currentColor = () => {
    const pal = currentPalette();
    return pal.colors[colorIndex % pal.colors.length];
  };

  function resize() {
    const wrap = canvas.parentElement;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const avail = Math.max(220, Math.min(rect.width, rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    size = avail;
    canvas.width = Math.round(avail * dpr);
    canvas.height = Math.round(avail * dpr);
    canvas.style.width = avail + 'px';
    canvas.style.height = avail + 'px';
    layer.width = canvas.width;
    layer.height = canvas.height;
    redrawLayerNeeded = true;
  }

  function worldToNorm(px, py) {
    const half = size / 2;
    const rMax = half * 0.94;
    let dx = (px - half) / rMax;
    let dy = (py - half) / rMax;
    if (rotation) {
      const cos = Math.cos(-rotation);
      const sin = Math.sin(-rotation);
      const rx = dx * cos - dy * sin;
      const ry = dx * sin + dy * cos;
      dx = rx;
      dy = ry;
    }
    const r = Math.hypot(dx, dy);
    if (r > 1.05) {
      dx /= r / 1.05;
      dy /= r / 1.05;
    }
    return [dx, dy];
  }

  function spawnSparkles(nx, ny, color, strokeFolds, reflect, count = 1) {
    if (reducedMotion()) return;
    const half = size / 2;
    const rMax = half * 0.94;
    const pts = mirrorPoints(nx, ny, strokeFolds, 0, 0, reflect);
    for (let i = 0; i < pts.length; i += Math.max(1, Math.floor(pts.length / 8))) {
      const [px, py] = pts[i];
      for (let k = 0; k < count; k++) {
        const a = Math.random() * TAU;
        sparkles.push({
          x: px * rMax,
          y: py * rMax,
          vx: Math.cos(a) * (0.2 + Math.random() * 0.6),
          vy: Math.sin(a) * (0.2 + Math.random() * 0.6),
          r: 1.2 + Math.random() * 1.8,
          life: 0.7 + Math.random() * 0.35,
          color,
        });
      }
    }
    if (sparkles.length > 140) sparkles.splice(0, sparkles.length - 140);
  }

  function renderSegment(targetCtx, prev, curr, stroke, rMax) {
    const f = stroke.folds || folds;
    const refl = stroke.reflect !== false;
    const prevPts = mirrorPoints(prev[0], prev[1], f, 0, 0, refl);
    const currPts = mirrorPoints(curr[0], curr[1], f, 0, 0, refl);
    const width = Math.max(1.4, stroke.size * rMax * 2);

    targetCtx.save();
    targetCtx.lineCap = 'round';
    targetCtx.lineJoin = 'round';

    if (stroke.brush === 'jewel') {
      targetCtx.fillStyle = stroke.color;
      targetCtx.strokeStyle = currentPalette().gold;
      targetCtx.lineWidth = Math.max(0.8, width * 0.16);
      targetCtx.shadowColor = stroke.color;
      targetCtx.shadowBlur = width * 1.1;
      for (let i = 0; i < currPts.length; i++) {
        const x = currPts[i][0] * rMax;
        const y = currPts[i][1] * rMax;
        targetCtx.beginPath();
        targetCtx.arc(x, y, width * 0.55, 0, TAU);
        targetCtx.fill();
        targetCtx.stroke();
      }
      targetCtx.restore();
      return;
    }

    const isFiligree = stroke.brush === 'filigree';
    targetCtx.strokeStyle = stroke.color;
    targetCtx.lineWidth = isFiligree ? Math.max(1.1, width * 0.68) : width;
    targetCtx.shadowColor = stroke.color;
    targetCtx.shadowBlur = isFiligree ? width * 1.8 : width * 0.9;
    targetCtx.beginPath();
    for (let i = 0; i < currPts.length; i++) {
      targetCtx.moveTo(prevPts[i][0] * rMax, prevPts[i][1] * rMax);
      targetCtx.lineTo(currPts[i][0] * rMax, currPts[i][1] * rMax);
    }
    targetCtx.stroke();

    // Inner silk thread highlight for tactile ceramic luster
    targetCtx.shadowBlur = 0;
    targetCtx.strokeStyle = isFiligree ? 'rgba(255,250,235,0.68)' : 'rgba(255,255,255,0.4)';
    targetCtx.lineWidth = Math.max(0.6, width * (isFiligree ? 0.28 : 0.24));
    targetCtx.beginPath();
    for (let i = 0; i < currPts.length; i++) {
      targetCtx.moveTo(prevPts[i][0] * rMax, prevPts[i][1] * rMax);
      targetCtx.lineTo(currPts[i][0] * rMax, currPts[i][1] * rMax);
    }
    targetCtx.stroke();
    targetCtx.restore();
  }

  function renderWholeStroke(targetCtx, stroke, rMax) {
    const pts = stroke.points;
    if (!pts || !pts.length) return;
    if (pts.length === 1) {
      renderSegment(targetCtx, pts[0], pts[0], stroke, rMax);
      return;
    }
    for (let i = 1; i < pts.length; i++) {
      renderSegment(targetCtx, pts[i - 1], pts[i], stroke, rMax);
    }
  }

  function rebuildLayer() {
    const half = size / 2;
    const rMax = half * 0.94;
    layerCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layerCtx.clearRect(0, 0, size, size);
    layerCtx.save();
    layerCtx.translate(half, half);
    for (const s of strokes) renderWholeStroke(layerCtx, s, rMax);
    if (activeStroke) renderWholeStroke(layerCtx, activeStroke, rMax);
    layerCtx.restore();
    redrawLayerNeeded = false;
  }

  function drawBackdrop(targetCtx, w, pal, t) {
    const half = w / 2;
    const grad = targetCtx.createRadialGradient(half, half, w * 0.03, half, half, half * 1.05);
    grad.addColorStop(0, pal.bg1);
    grad.addColorStop(0.75, pal.bg0);
    grad.addColorStop(1, '#04070f');
    targetCtx.fillStyle = grad;
    targetCtx.fillRect(0, 0, w, w);

    if (!reducedMotion()) {
      targetCtx.save();
      for (const m of motes) {
        const px = ((m.x + Math.sin(t / 7000 + m.phase) * 0.03) % 1) * w;
        const py = (((m.y - (t * m.speed) / 1000) % 1) + 1) % 1 * w;
        const a = 0.08 + 0.09 * (0.5 + 0.5 * Math.sin(t / 1500 + m.phase));
        targetCtx.globalAlpha = a;
        targetCtx.fillStyle = pal.gold;
        targetCtx.beginPath();
        targetCtx.arc(px, py, m.r, 0, TAU);
        targetCtx.fill();
      }
      targetCtx.restore();
    }
  }

  function drawCompassGuide(targetCtx, pal, rMax) {
    targetCtx.save();
    targetCtx.strokeStyle = pal.gold;
    targetCtx.globalAlpha = 0.16;
    targetCtx.lineWidth = 1;
    for (const f of [0.22, 0.48, 0.74, 0.96]) {
      targetCtx.beginPath();
      targetCtx.arc(0, 0, rMax * f, 0, TAU);
      targetCtx.stroke();
    }
    targetCtx.globalAlpha = 0.11;
    for (let i = 0; i < folds; i++) {
      const a = (i / folds) * TAU;
      targetCtx.beginPath();
      targetCtx.moveTo(0, 0);
      targetCtx.lineTo(Math.cos(a) * rMax, Math.sin(a) * rMax);
      targetCtx.stroke();
    }
    // Delicate outer scalloped star frame
    targetCtx.globalAlpha = 0.28;
    targetCtx.lineWidth = 1.25;
    targetCtx.beginPath();
    const pts = folds * 2;
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * TAU;
      const r = i % 2 === 0 ? rMax * 0.995 : rMax * 0.92;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) targetCtx.moveTo(x, y);
      else targetCtx.lineTo(x, y);
    }
    targetCtx.closePath();
    targetCtx.stroke();
    targetCtx.restore();
  }

  function drawCenterSeal(targetCtx, pal, rMax) {
    targetCtx.save();
    const r = Math.max(5, rMax * 0.045);
    targetCtx.fillStyle = pal.bg0;
    targetCtx.strokeStyle = pal.gold;
    targetCtx.lineWidth = 1.4;
    targetCtx.beginPath();
    targetCtx.arc(0, 0, r, 0, TAU);
    targetCtx.fill();
    targetCtx.stroke();
    targetCtx.fillStyle = pal.gold;
    targetCtx.beginPath();
    targetCtx.arc(0, 0, r * 0.4, 0, TAU);
    targetCtx.fill();
    targetCtx.restore();
  }

  function drawSparkles(targetCtx, dt) {
    if (!sparkles.length) return;
    targetCtx.save();
    for (const sp of sparkles) {
      sp.x += sp.vx * dt * 60;
      sp.y += sp.vy * dt * 60;
      sp.life -= dt * 1.4;
      if (sp.life <= 0) continue;
      targetCtx.globalAlpha = Math.max(0, sp.life);
      targetCtx.fillStyle = sp.color;
      targetCtx.beginPath();
      targetCtx.arc(sp.x, sp.y, sp.r * sp.life, 0, TAU);
      targetCtx.fill();
    }
    targetCtx.restore();
    sparkles = sparkles.filter((sp) => sp.life > 0);
  }

  function triggerWeaveSound(nx, ny, force = false) {
    const now = performance.now();
    if (!force && now - lastNoteAt < 115) return;
    lastNoteAt = now;
    const rNorm = Math.min(1, Math.hypot(nx, ny));
    hooks.onWeaveNote?.(rNorm);
  }

  function stepInspire() {
    if (!inspireQueue.length) return;
    const current = inspireQueue[0];
    if (!current.started) {
      current.started = true;
      activeStroke = {
        points: [current.points[0]],
        color: current.color,
        brush: current.brush,
        size: current.size,
        folds,
        reflect: current.reflect,
      };
      inspireCursor = 1;
      redrawLayerNeeded = true;
      triggerWeaveSound(current.points[0][0], current.points[0][1], true);
      return;
    }
    const batch = reducedMotion() ? current.points.length : 1;
    for (let b = 0; b < batch && inspireCursor < current.points.length; b++) {
      const p = current.points[inspireCursor++];
      const prev = activeStroke.points[activeStroke.points.length - 1];
      activeStroke.points.push(p);
      const half = size / 2;
      layerCtx.save();
      layerCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      layerCtx.translate(half, half);
      renderSegment(layerCtx, prev, p, activeStroke, half * 0.94);
      layerCtx.restore();
      if (inspireCursor % 4 === 0) triggerWeaveSound(p[0], p[1]);
      if (inspireCursor % 3 === 0) spawnSparkles(p[0], p[1], current.color, folds, true, 1);
    }
    if (inspireCursor >= current.points.length) {
      strokes.push(activeStroke);
      activeStroke = null;
      inspireQueue.shift();
      hooks.onChange?.();
    }
  }

  function renderFrame(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;

    if (inspireQueue.length) stepInspire();
    if (redrawLayerNeeded) rebuildLayer();
    if (spin && !reducedMotion()) rotation += dt * 0.24;

    const pal = currentPalette();
    const half = size / 2;
    const rMax = half * 0.94;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBackdrop(ctx, size, pal, now);

    ctx.save();
    ctx.translate(half, half);
    if (rotation) ctx.rotate(rotation);
    if (showGuide) drawCompassGuide(ctx, pal, rMax);
    ctx.drawImage(layer, -half, -half, size, size);
    drawCenterSeal(ctx, pal, rMax);
    drawSparkles(ctx, dt);
    ctx.restore();

    raf = requestAnimationFrame(renderFrame);
  }

  function start() {
    resize();
    if (raf) return;
    lastFrame = performance.now();
    raf = requestAnimationFrame(renderFrame);
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = null;
  }

  /* ── pointer interaction ────────────────────────── */
  function pointFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    return worldToNorm(event.clientX - rect.left, event.clientY - rect.top);
  }

  canvas.addEventListener('pointerdown', (event) => {
    inspireQueue = [];
    canvas.setPointerCapture(event.pointerId);
    const [nx, ny] = pointFromEvent(event);
    activeStroke = {
      points: [[nx, ny]],
      color: currentColor(),
      brush,
      size: brush === 'filigree' ? 0.011 : brush === 'jewel' ? 0.018 : 0.019,
      folds,
      reflect: true,
    };
    const half = size / 2;
    layerCtx.save();
    layerCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layerCtx.translate(half, half);
    renderSegment(layerCtx, [nx, ny], [nx, ny], activeStroke, half * 0.94);
    layerCtx.restore();
    spawnSparkles(nx, ny, activeStroke.color, folds, true, 1);
    triggerWeaveSound(nx, ny, true);
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!activeStroke) return;
    const samples = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [];
    const pts = samples.length ? [...samples, event] : [event];
    const half = size / 2;
    layerCtx.save();
    layerCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layerCtx.translate(half, half);
    for (const s of pts) {
      const [nx, ny] = pointFromEvent(s);
      const prev = activeStroke.points[activeStroke.points.length - 1];
      if (Math.hypot(nx - prev[0], ny - prev[1]) < 0.008) continue;
      activeStroke.points.push([nx, ny]);
      renderSegment(layerCtx, prev, [nx, ny], activeStroke, half * 0.94);
      triggerWeaveSound(nx, ny);
      if (activeStroke.points.length % 3 === 0) spawnSparkles(nx, ny, activeStroke.color, folds, true, 1);
    }
    layerCtx.restore();
  });

  function finishStroke() {
    if (!activeStroke) return;
    strokes.push(activeStroke);
    activeStroke = null;
    hooks.onChange?.();
  }
  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', finishStroke);
  canvas.addEventListener('pointerleave', finishStroke);

  /* ── controls ───────────────────────────────────── */
  function inspire() {
    inspireSeed += 1;
    inspireQueue = buildInspirationStrokes(inspireSeed, folds, currentPalette()).map((s) => ({
      ...s,
      started: false,
    }));
  }

  function clear() {
    inspireQueue = [];
    activeStroke = null;
    strokes = [];
    sparkles = [];
    redrawLayerNeeded = true;
    hooks.onChange?.();
  }

  function undo() {
    inspireQueue = [];
    activeStroke = null;
    if (!strokes.length) return false;
    strokes.pop();
    redrawLayerNeeded = true;
    hooks.onChange?.();
    return true;
  }

  function setFolds(next) {
    folds = next;
    redrawLayerNeeded = true;
  }

  function setPalette(index) {
    paletteIndex = ((index % SHAMSA_PALETTES.length) + SHAMSA_PALETTES.length) % SHAMSA_PALETTES.length;
    colorIndex = 0;
  }

  function setColor(index) {
    colorIndex = index;
  }

  function setBrush(next) {
    brush = next;
  }

  function toggleSpin() {
    spin = !spin;
    return spin;
  }

  function toggleGuide() {
    showGuide = !showGuide;
    return showGuide;
  }

  function exportPng() {
    const out = document.createElement('canvas');
    const outSize = 1080;
    out.width = outSize;
    out.height = outSize;
    const octx = out.getContext('2d');
    const pal = currentPalette();
    const half = outSize / 2;
    const rMax = half * 0.9;
    drawBackdrop(octx, outSize, pal, 0);
    octx.save();
    octx.translate(half, half);
    drawCompassGuide(octx, pal, rMax);
    for (const s of strokes) renderWholeStroke(octx, s, rMax);
    drawCenterSeal(octx, pal, rMax);
    octx.restore();
    return out.toDataURL('image/png');
  }

  return {
    start,
    stop,
    resize,
    inspire,
    clear,
    undo,
    setFolds,
    setPalette,
    setColor,
    setBrush,
    toggleSpin,
    toggleGuide,
    setReducedMotion(value) {
      explicitReducedMotion = typeof value === 'boolean' ? value : null;
    },
    exportPng,
    get hasStrokes() { return strokes.length > 0; },
    get palette() { return currentPalette(); },
    get folds() { return folds; },
    get brush() { return brush; },
    get spinning() { return spin; },
  };
}

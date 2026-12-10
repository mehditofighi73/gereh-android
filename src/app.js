import { LEVELS, CHAPTERS } from './data/levels.js';
import { normalizeLevel } from './core/level.js';
import { generateLevel, makeWalls } from './core/generator.js';
import { createStudioPuzzle, decodeStudioCode, createUndoHistory } from './core/studio.js';
import { expandMotif, encodeMotifCode, decodeMotifCode } from './core/motif.js';
import { createPuzzleFromMotif } from './core/motif-puzzle.js';
import { getDailyKey, getDailyKeyOffset, createDailyLevel } from './core/daily.js';
import { createTutorialLevel, getTutorialStage } from './core/tutorial.js';
import { hashString, createRng } from './core/rng.js';
import {
  createState,
  pressCell,
  dragTo,
  endStroke,
  undo,
  redo,
  resetStrands,
} from './core/state.js';
import { checkSolved } from './core/validate.js';
import { createRenderer } from './render/renderer.js';
import { THEMES, STRAND_COLORS } from './render/theme.js';
import { createI18n } from './i18n.js';
import { createStore } from './store.js';
import { createAudio } from './audio.js';
import { VERSION } from './version.js';
import { triggerHaptic } from './native.js';

const el = (id) => document.getElementById(id);

export function createApp() {
  const store = createStore();
  const i18n = createI18n(store);
  const audio = createAudio(store);

  const canvas = el('board');
  const boardWrap = el('board-wrap');
  const modal = el('modal');
  const modalBody = el('modal-body');
  const toast = el('board-toast');

  const renderer = createRenderer(canvas);

  let level = null;
  let state = null;
  let mode = 'campaign';
  let activeDailyKey = null;
  let tutorialStage = 1;
  let levelIndex = 0;
  let raf = null;
  let lastFrame = 0;
  let startedAt = 0;
  let elapsed = 0;
  let timerId = null;
  let hint = null;
  let dragging = false;
  let lastErrorAt = 0;
  let currentChapter = 1;
  let won = false;
  let studioCurrent = null;
  let studioWalls = new Set();
  let studioGridReady = false;
  let studioWallsEdited = false;
  const studioWallHistory = createUndoHistory();
  let motifDraft = { schema: 1, symmetry: 8, reflect: true, color: '#d6a84b', width: 3, points: [[0.35, 0.2], [0.7, 0.55], [0.45, 0.82]] };
  let motifSelectedPoint = null;
  const motifHistory = createUndoHistory([JSON.stringify(motifDraft.points)], 40);

  /* ── helpers ─────────────────────────────────────── */
  const t = (key, vars) => i18n.t(key, vars);

  function renderTutorialCoach() {
    const panel = el('tutorial-coach');
    if (!panel) return;
    panel.hidden = mode !== 'tutorial';
    if (mode !== 'tutorial') return;
    const stage = Math.max(1, Math.min(3, tutorialStage));
    el('tutorial-progress').textContent = t('tutorial.progress', { current: i18n.num(stage), total: i18n.num(3) });
    el('tutorial-title').textContent = t(`tutorial.step${stage}.title`);
    el('tutorial-copy').textContent = t(`tutorial.step${stage}.body`);
    panel.dataset.stage = String(stage);
  }

  function syncTutorialStage() {
    if (mode !== 'tutorial' || !state) return;
    const next = getTutorialStage(state);
    if (next !== tutorialStage) {
      tutorialStage = next;
      renderTutorialCoach();
    }
  }

  function showScreen(name) {
    document.querySelectorAll('.screen').forEach((s) => {
      s.classList.toggle('is-active', s.dataset.screen === name);
    });
    if (name === 'game') {
      resizeBoard();
      startLoop();
    } else {
      stopLoop();
    }
  }

  function haptic(kind) {
    if (store.getSetting('haptics', true)) triggerHaptic(kind);
  }

  function toastMessage(key) {
    toast.textContent = t(key);
    toast.hidden = false;
    toast.style.animation = 'none';
    void toast.offsetWidth;
    toast.style.animation = '';
    clearTimeout(toastMessage._timer);
    toastMessage._timer = setTimeout(() => {
      toast.hidden = true;
    }, 1700);
  }

  function openModal(html) {
    modalBody.innerHTML = html;
    modal.hidden = false;
    modalBody.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeModal));
  }

  function closeModal() {
    modal.hidden = true;
    modalBody.innerHTML = '';
  }

  modal.querySelector('.modal__scrim').addEventListener('click', closeModal);
  modal.querySelector('.modal__close').addEventListener('click', closeModal);

  /* ── menu ────────────────────────────────────────── */
  function renderMenu() {
    const totals = store.totals(LEVELS.length);
    const streak = store.dailyStreak();
    const stats = el('menu-stats');
    const achievements = store.achievementSummary();
    const xp = el('menu-xp');
    if (xp) xp.textContent = `${i18n.num(achievements.xp)} XP`;
    const tutorialTag = document.querySelector('.menu-card__tag');
    if (tutorialTag) tutorialTag.textContent = t(store.getSetting('tutorialSeen', false) ? 'menu.tutorial.replay' : 'menu.tutorial.tag');
    stats.innerHTML = `
      <span><b>${i18n.num(totals.done)}</b>/${i18n.num(totals.total)}</span>
      <span><b>${i18n.num(totals.stars)}</b> ★</span>
      ${streak ? `<span><b>${i18n.num(streak)}</b> ${t('menu.statStreak', { days: '' }).replace(/\{days\}/, '').trim()}</span>` : ''}
      <span><b>${i18n.num(achievements.unlocked.length)}</b> ${i18n.lang === 'fa' ? 'نشان' : 'badges'}</span>
    `;
  }

  function nextLevelIndex() {
    for (let i = 0; i < LEVELS.length; i++) {
      if (!store.isLevelDone(LEVELS[i].id)) return i;
    }
    return LEVELS.length - 1;
  }

  /* ── level select ────────────────────────────────── */
  function renderLevels(chapterId = currentChapter) {
    currentChapter = chapterId;
    const tabs = el('chapter-tabs');
    tabs.innerHTML = '';
    CHAPTERS.forEach((ch) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip' + (ch.id === chapterId ? ' is-active' : '');
      chip.textContent = t(`chapter.${ch.id}.name`, ch.name);
      chip.addEventListener('click', () => renderLevels(ch.id));
      tabs.appendChild(chip);
    });

    const chapter = CHAPTERS.find((c) => c.id === chapterId) || CHAPTERS[0];
    el('chapter-note').textContent = t(`chapter.${chapter.id}.blurb`, chapter.blurb);

    const grid = el('level-grid');
    grid.innerHTML = '';
    LEVELS.forEach((def, i) => {
      if (def.chapter !== chapterId) return;
      const cell = document.createElement('button');
      cell.type = 'button';
      const done = store.isLevelDone(def.id);
      const firstOfChapter = LEVELS[i - 1] && LEVELS[i - 1].chapter !== def.chapter;
      const unlocked = firstOfChapter || i === 0 || store.isLevelDone(LEVELS[i - 1].id);
      cell.className = 'level-cell' + (done ? ' is-done' : '') + (unlocked ? '' : ' is-locked');
      const pips = Array.from({ length: 5 }, (_, k) => `<i class="${k < def.difficulty ? 'on' : ''}"></i>`).join('');
      cell.innerHTML = `<span class="level-cell__pips">${pips}</span><span>${i18n.num(i + 1)}</span>${
        done ? `<span class="level-cell__stars">${'★'.repeat(store.levelResult(def.id)?.stars || 1)}</span>` : ''
      }`;
      cell.title = t(`level.${def.id}.name`, def.name);
      cell.addEventListener('click', () => {
        if (!unlocked) {
          toastMessage('levels.locked');
          return;
        }
        startLevel(i, 'campaign');
      });
      grid.appendChild(cell);
    });
  }

  /* ── game ────────────────────────────────────────── */
  function startLevel(index, kind = 'campaign', customDef = null) {
    const def = customDef || LEVELS[index];
    if (!def) return;
    levelIndex = index;
    mode = kind;
    if (kind !== 'daily') activeDailyKey = null;
    tutorialStage = 1;
    level = normalizeLevel(def);
    state = createState(level);
    won = false;
    hint = null;
    elapsed = 0;
    startedAt = 0;

    el('game-name').textContent = t(`level.${def.id}.name`, def.name);
    const chapterMeta = CHAPTERS.find((c) => c.id === def.chapter);
    const chapterName = chapterMeta ? t(`chapter.${chapterMeta.id}.name`, chapterMeta.name) : '';
    el('game-meta').textContent = chapterName
      ? `${chapterName} · ${t('game.colours', { n: i18n.num(level.colors) })}`
      : t('game.colours', { n: i18n.num(level.colors) });
    renderTutorialCoach();
    updateHud();
    showScreen('game');
    resizeBoard();
  }

  function updateHud() {
    if (!state) return;
    el('game-time').textContent = formatTime(elapsed);
    el('game-moves').textContent = i18n.num(state.moves);
  }

  function formatTime(ms) {
    const total = Math.floor(ms / 1000);
    const m = Math.floor(total / 60);
    const s = total % 60;
    const str = m + ':' + String(s).padStart(2, '0');
    return i18n.lang === 'fa' ? str.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]) : str;
  }

  function resizeBoard() {
    if (!level) return;
    renderer.resize(level);
  }

  function startLoop() {
    if (raf) return;
    lastFrame = performance.now();
    const frame = (now) => {
      const dt = Math.min(0.05, (now - lastFrame) / 1000);
      lastFrame = now;
      if (state) {
        if (startedAt && !won) elapsed = now - startedAt;
        updateHud();
        renderer.draw(state, THEMES[store.getSetting('theme', 'dark')], {
          time: now,
          dt,
          hint,
        });
        if (hint && performance.now() > hint.until) hint = null;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }

  function stopLoop() {
    if (raf) cancelAnimationFrame(raf);
    raf = null;
  }

  /* ── input ───────────────────────────────────────── */
  function cellFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    return renderer.cellAt(px, py);
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (!state || won) return;
    audio.resume();
    canvas.setPointerCapture(event.pointerId);
    const cell = cellFromEvent(event);
    const res = pressCell(state, cell);
    if (!res.ok) {
      if (res.reason === 'wall') toastMessage('toast.wall');
      else if (res.reason === 'empty') toastMessage('toast.start');
      playError();
      return;
    }
    dragging = true;
    if (!startedAt) startedAt = performance.now();
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!dragging || !state) return;
    const cell = cellFromEvent(event);
    if (cell < 0) return;
    const res = dragTo(state, cell);
    if (res.ok) {
      if (!res.noop) {
        audio.place(res.retrace ? 0 : 0);
        haptic('light');
        afterMove();
      }
    } else {
      if (res.reason === 'foreign-dot') toastMessage('toast.foreign');
      else if (res.reason === 'wall') toastMessage('toast.wall');
      else if (res.reason === 'complete') toastMessage('toast.locked');
      else playError();
    }
  });

  const stopDrag = () => {
    if (!state) return;
    dragging = false;
    endStroke(state);
  };
  canvas.addEventListener('pointerup', stopDrag);
  canvas.addEventListener('pointercancel', stopDrag);
  canvas.addEventListener('pointerleave', stopDrag);

  function playError() {
    const now = performance.now();
    if (now - lastErrorAt < 220) return;
    lastErrorAt = now;
    audio.error();
    haptic('error');
  }

  function afterMove() {
    if (!state) return;
    syncTutorialStage();
    const result = checkSolved(state);
    if (result.solved && !won) {
      win();
      return;
    }
    const allFilled = result.empty.length === 0;
    if (allFilled && result.incomplete.length) toastMessage('toast.full');
    updateHud();
  }

  /* ── win ─────────────────────────────────────────── */
  function par() {
    if (!level) return 1;
    let total = 0;
    for (let c = 0; c < level.colors; c++) {
      total += level.solution[c].length - (level.prefill[c] || []).length;
    }
    return Math.max(1, total);
  }

  function starsFor(moves) {
    const p = par();
    if (moves <= p + 2) return 3;
    if (moves <= Math.round(p * 1.35)) return 2;
    return 1;
  }

  function win() {
    won = true;
    dragging = false;
    endStroke(state);
    elapsed = startedAt ? performance.now() - startedAt : 0;
    audio.win();
    haptic('success');
    renderer.spawnParticles(state);

    const stars = starsFor(state.moves);
    const def = LEVELS[levelIndex];
    let newBest = false;
    if (mode === 'campaign' && def) {
      const res = store.recordLevel(def.id, { time: elapsed, moves: state.moves, stars });
      newBest = res.newBest;
    } else if (mode === 'daily') {
      const key = activeDailyKey || dailyKey();
      const prev = store.dailyResult(key);
      const better = !prev || elapsed < prev.time;
      store.recordDaily(key, { done: true, time: better ? elapsed : prev.time, moves: state.moves });
      newBest = better;
    } else if (mode === 'tutorial') {
      store.setSetting('tutorialSeen', true);
    }

    const prevResult = mode === 'campaign' && def ? store.levelResult(def.id) : null;
    const bestTime = mode === 'daily'
      ? (store.dailyResult(activeDailyKey || dailyKey())?.time ?? elapsed)
      : (prevResult ? prevResult.bestTime : elapsed);

    setTimeout(() => {
      const isLast = mode !== 'daily' && (mode !== 'campaign' || levelIndex >= LEVELS.length - 1);
      openModal(`
        <h3>${t('win.title')}</h3>
        <p>${t('win.sub')}</p>
        <div class="win-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
        <div class="win-grid">
          <div><b>${formatTime(elapsed)}</b><span>${t('win.time')}</span></div>
          <div><b>${i18n.num(state.moves)}</b><span>${t('win.moves')}</span></div>
          <div><b>${formatTime(bestTime)}</b><span>${t('win.best')}</span></div>
        </div>
        ${newBest ? `<p style="color:var(--gold)">${t('win.newbest')}</p>` : ''}
        <div class="modal__actions">
          <button class="btn" data-act="levels">${mode === 'studio' ? t('studio.backToStudio') : mode === 'tutorial' ? t('tutorial.doneMenu') : t('win.levels')}</button>
          <button class="btn" data-act="retry">${t('win.retry')}</button>
          ${
            isLast
              ? ''
              : `<button class="btn btn--primary" data-act="next">${t('win.next')}</button>`
          }
        </div>
      `);
      modalBody.querySelector('[data-act="levels"]').addEventListener('click', () => {
        closeModal();
        if (mode === 'studio') {
          renderStudioSaved();
          showScreen('studio');
        } else if (mode === 'tutorial') {
          renderMenu();
          showScreen('menu');
        } else if (mode === 'daily') {
          openDailyHub();
        } else {
          renderLevels();
          showScreen('levels');
        }
      });
      modalBody.querySelector('[data-act="retry"]').addEventListener('click', () => {
        closeModal();
        restart();
      });
      const nextBtn = modalBody.querySelector('[data-act="next"]');
      if (nextBtn) {
        nextBtn.addEventListener('click', () => {
          closeModal();
          if (mode === 'daily') {
            openDailyHub();
          } else {
            startLevel(levelIndex + 1, 'campaign');
          }
        });
      }
    }, 700);
  }

  function restart() {
    if (!level) return;
    state = createState(level);
    won = false;
    hint = null;
    elapsed = 0;
    startedAt = 0;
    tutorialStage = 1;
    renderTutorialCoach();
    updateHud();
  }

  /* ── tools ───────────────────────────────────────── */
  function doUndo() {
    if (!state) return;
    if (undo(state)) {
      audio.undo();
      syncTutorialStage();
      updateHud();
    }
  }

  function doRedo() {
    if (!state) return;
    if (redo(state)) {
      audio.place(3);
      syncTutorialStage();
      updateHud();
    }
  }

  function doReset() {
    if (!state) return;
    resetStrands(state);
    startedAt = 0;
    elapsed = 0;
    won = false;
    tutorialStage = 1;
    renderTutorialCoach();
    audio.undo();
    updateHud();
  }

  function doHint() {
    if (!state || !level) return;
    let best = null;
    for (let c = 0; c < state.colors; c++) {
      const drawn = new Set(state.strands[c]);
      const sol = level.solution[c];
      const next = sol.find((cell) => !drawn.has(cell));
      if (next === undefined) continue;
      if (!best || state.strands[c].length < best.drawn) {
        best = { cell: next, drawn: state.strands[c].length };
      }
    }
    if (!best) {
      toastMessage('toast.full');
      return;
    }
    hint = { cell: best.cell, until: performance.now() + 3400 };
    toastMessage('toast.hint');
  }

  /* ── daily & sandbox ─────────────────────────────── */
  const dailyKey = (date = new Date()) => getDailyKey(date);
  const dailyKeyOffset = (offset, baseDate = new Date()) => getDailyKeyOffset(offset, baseDate);
  const dailyDef = (key = dailyKey()) => createDailyLevel(key);

  function renderDailyHub() {
    const list = el('daily-list');
    list.replaceChildren();
    const streak = store.dailyStreak();
    el('daily-streak').textContent = t('daily.streakValue', { count: i18n.num(streak) });
    const baseDate = new Date();
    const today = dailyKey(baseDate);
    for (let offset = 0; offset > -7; offset--) {
      const key = dailyKeyOffset(offset, baseDate);
      const record = store.dailyResult(key);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'daily-entry' + (record?.done ? ' is-complete' : '') + (key === today ? ' is-today' : '');
      const [year, month, day] = key.split('-').map(Number);
      const date = new Date(year, month - 1, day, 12);
      const locale = i18n.lang === 'fa' ? 'fa-IR' : 'en-US';
      const dateLabel = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(date);
      const title = document.createElement('strong');
      title.textContent = key === today ? t('daily.today') : dateLabel;
      const dateText = document.createElement('small');
      dateText.textContent = key;
      const status = document.createElement('span');
      status.className = 'daily-entry__status';
      status.textContent = record?.done
        ? `${t('daily.completed')} · ${formatTime(record.time || 0)}`
        : t('daily.notDone');
      button.append(title, dateText, status);
      button.addEventListener('click', () => startDaily(key));
      list.appendChild(button);
    }
  }

  function openDailyHub() {
    renderDailyHub();
    showScreen('daily');
  }

  function startDaily(key = dailyKey()) {
    const def = dailyDef(key);
    if (!def) {
      toastMessage('toast.start');
      return;
    }
    activeDailyKey = key;
    startLevel(-1, 'daily', def);
  }

  function startSandbox() {
    const def = generateLevel({
      w: 7,
      h: 7,
      colors: 5,
      wallPattern: 'scatter',
      seed: (Date.now() ^ 0x5f3a) >>> 0,
      budgetMs: 800,
    });
    if (!def) return;
    startLevel(-1, 'sandbox', {
      id: 'sandbox',
      chapter: 0,
      name: { fa: 'میزِ کار', en: 'Workbench' },
      colors: 5,
      difficulty: 1,
      ...def,
    });
  }

  function studioNotice(message) {
    const status = el('studio-status');
    status.textContent = message;
    status.hidden = false;
    clearTimeout(studioNotice.timer);
    studioNotice.timer = setTimeout(() => { status.hidden = true; }, 2800);
  }

  function renderStudioWallGrid(reset = false) {
    const size = Number(el('studio-size').value);
    const pattern = el('studio-walls').value;
    if (reset || !studioGridReady) {
      studioWalls = new Set(makeWalls(size, size, pattern, createRng(0x47455245)).map(([x, y]) => `${x},${y}`));
      studioWallsEdited = false;
      studioWallHistory.reset([...studioWalls]);
      studioGridReady = true;
    }
    const grid = el('studio-wall-grid');
    grid.style.gridTemplateColumns = `repeat(${size}, minmax(0, 1fr))`;
    grid.replaceChildren();
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const key = `${x},${y}`;
        const frame = x === 0 || y === 0 || x === size - 1 || y === size - 1;
        const wall = studioWalls.has(key);
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = `studio-cell ${(x + y) % 2 === 0 ? 'is-light' : 'is-dark'}${wall ? ' is-wall' : ''}${frame ? ' is-frame' : ''}`;
        cell.dataset.studioCell = key;
        cell.disabled = frame;
        cell.setAttribute('aria-pressed', String(wall));
        cell.setAttribute('aria-label', frame
          ? (i18n.lang === 'fa' ? 'حاشیهٔ ثابت' : 'Fixed frame')
          : wall
            ? (i18n.lang === 'fa' ? 'مانع' : 'Obstacle')
            : (i18n.lang === 'fa' ? 'خانهٔ آزاد' : 'Open cell'));
        cell.textContent = wall ? '✦' : '';
        grid.appendChild(cell);
      }
    }
    el('studio-wall-count').textContent = t('studio.wallCount', { count: i18n.num(studioWalls.size) });
    el('studio-wall-undo').disabled = !studioWallHistory.canUndo();
    el('studio-wall-redo').disabled = !studioWallHistory.canRedo();
  }

  function undoStudioWalls() {
    const previous = studioWallHistory.undo();
    if (!previous) return;
    studioWalls = new Set(previous);
    studioWallsEdited = true;
    studioCurrent = null;
    el('studio-result').hidden = true;
    renderStudioWallGrid(false);
  }

  function redoStudioWalls() {
    const next = studioWallHistory.redo();
    if (!next) return;
    studioWalls = new Set(next);
    studioWallsEdited = true;
    studioCurrent = null;
    el('studio-result').hidden = true;
    renderStudioWallGrid(false);
  }

  function setStudioActionsDisabled(disabled) {
    ['studio-play-btn', 'studio-save-btn', 'studio-copy-btn', 'studio-share-btn']
      .forEach((id) => { el(id).disabled = disabled; });
  }

  function renderStudioPuzzlePreview(levelDef) {
    const grid = el('studio-preview-grid');
    grid.replaceChildren();
    grid.style.gridTemplateColumns = `repeat(${levelDef.w}, minmax(0, 1fr))`;
    const walls = new Set((levelDef.walls || []).map(([x, y]) => y * levelDef.w + x));
    const dots = new Map((levelDef.dots || []).map(([x, y, color]) => [y * levelDef.w + x, color]));
    for (let index = 0; index < levelDef.w * levelDef.h; index++) {
      const cell = document.createElement('span');
      const isWall = walls.has(index);
      const hasDot = dots.has(index);
      cell.className = `studio-preview-cell ${(index % levelDef.w + Math.floor(index / levelDef.w)) % 2 ? 'is-dark' : 'is-light'}${isWall ? ' is-wall' : ''}${hasDot ? ' is-dot' : ''}`;
      cell.textContent = isWall ? '✦' : '';
      if (hasDot) cell.style.setProperty('--preview-dot-color', STRAND_COLORS[dots.get(index)] || STRAND_COLORS[0]);
      grid.appendChild(cell);
    }
  }

  function showStudioResult(levelDef, code, quality = null) {
    studioCurrent = levelDef;
    el('studio-result').hidden = false;
    setStudioActionsDisabled(false);
    el('studio-code').value = code;
    el('studio-summary').textContent = t('studio.summary', {
      size: `${i18n.num(levelDef.w)}×${i18n.num(levelDef.h)}`,
      colors: i18n.num(levelDef.colors),
      walls: i18n.num((levelDef.walls || []).length),
    });
    if (quality) {
      el('studio-summary').textContent += ` · ${t('studio.quality')}: ${t(`studio.quality.${quality.label}`)} ${t('studio.quality.score', { score: i18n.num(quality.score) })}`;
    }
    renderStudioPuzzlePreview(levelDef);
  }

  function renderStudioSaved() {
    const list = el('studio-saved-list');
    list.replaceChildren();
    const saved = store.savedStudioLevels();
    if (!saved.length) {
      const empty = document.createElement('p');
      empty.className = 'studio__empty';
      empty.textContent = t('studio.noSaved');
      list.appendChild(empty);
      return;
    }
    for (const entry of saved) {
      const row = document.createElement('article');
      row.className = 'studio-saved-row';
      const body = document.createElement('div');
      body.className = 'studio-saved-row__body';
      const title = document.createElement('strong');
      title.textContent = entry.name;
      const meta = document.createElement('small');
      meta.textContent = entry.createdAt ? new Date(entry.createdAt).toLocaleDateString(i18n.lang === 'fa' ? 'fa-IR' : 'en-US') : '';
      body.append(title, meta);
      const actions = document.createElement('div');
      actions.className = 'studio-saved-row__actions';
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'btn btn--ghost';
      play.textContent = t('studio.playSaved');
      play.addEventListener('click', () => {
        const decoded = decodeStudioCode(entry.code);
        if (!decoded.ok) { studioNotice(t('studio.invalid')); return; }
        startLevel(-1, 'studio', decoded.level);
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn--ghost';
      remove.textContent = t('studio.removeSaved');
      remove.addEventListener('click', () => {
        if (store.removeStudioLevel(entry.id)) {
          renderStudioSaved();
        } else {
          studioNotice(t('studio.removeError'));
        }
      });
      actions.append(play, remove);
      row.append(body, actions);
      list.appendChild(row);
    }
  }

  function generateStudioPuzzle() {
    const size = Number(el('studio-size').value);
    const colors = Number(el('studio-colors').value);
    const wallPattern = el('studio-walls').value;
    const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    const walls = studioWallsEdited
      ? [...studioWalls].map((cell) => cell.split(',').map(Number))
      : undefined;
    const result = createStudioPuzzle({ w: size, h: size, colors, wallPattern, seed, budgetMs: 1800, walls });
    if (!result.ok) {
      studioCurrent = null;
      el('studio-result').hidden = false;
      el('studio-code').value = '';
      setStudioActionsDisabled(true);
      const errorMessage = i18n.lang === 'fa'
        ? (result.error || t('studio.generateError'))
        : 'Could not generate this board. Try a smaller size or fewer colours.';
      el('studio-summary').textContent = errorMessage;
      studioNotice(errorMessage);
      return;
    }
    if (!studioWallsEdited) {
      studioWalls = new Set(result.level.walls.map(([x, y]) => `${x},${y}`));
      studioWallHistory.reset([...studioWalls]);
      renderStudioWallGrid(false);
    }
    showStudioResult(result.level, result.code);
    studioNotice(t('studio.generated'));
  }

  function saveStudioPuzzle() {
    if (!studioCurrent) return;
    const entry = {
      id: studioCurrent.id,
      name: i18n.lang === 'fa' ? 'گرهٔ من' : 'My knot',
      code: el('studio-code').value,
      createdAt: new Date().toISOString(),
    };
    if (store.saveStudioLevel(entry)) {
      renderStudioSaved();
      studioNotice(t('studio.savedOk'));
    } else {
      studioNotice(t('studio.saveError'));
    }
  }

  function importStudioPuzzle() {
    const code = el('studio-import-code').value.trim();
    const decoded = decodeStudioCode(code);
    if (!decoded.ok) { studioNotice(t('studio.invalid')); return; }
    el('studio-size').value = String(decoded.level.w);
    el('studio-walls').value = decoded.level.wallPattern || 'none';
    studioWalls = new Set((decoded.level.walls || []).map(([x, y]) => `${x},${y}`));
    studioWallHistory.reset([...studioWalls]);
    studioWallsEdited = true;
    studioGridReady = true;
    renderStudioWallGrid(false);
    showStudioResult(decoded.level, code);
    studioNotice(t('studio.generated'));
  }

  async function copyStudioCode() {
    const field = el('studio-code');
    if (!field.value) return;
    field.focus();
    field.select();
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(field.value);
    } catch { /* Selected text remains available for manual copy. */ }
    studioNotice(t('studio.copied'));
  }

  async function shareStudioCode() {
    const code = el('studio-code').value;
    if (!code) return;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: i18n.lang === 'fa' ? 'گره | معمای من' : 'Gereh | My puzzle',
          text: code,
        });
        studioNotice(t('studio.shared'));
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
      }
    }
    await copyStudioCode();
  }


  function motifNotice(message) {
    const status = el('motif-status');
    status.textContent = message;
    status.hidden = false;
    clearTimeout(motifNotice.timer);
    motifNotice.timer = setTimeout(() => { status.hidden = true; }, 2600);
  }

  function renderMotifPreview() {
    const svg = el('motif-preview');
    svg.replaceChildren();
    const ns = 'http://www.w3.org/2000/svg';
    const make = (name, attrs = {}) => {
      const node = document.createElementNS(ns, name);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
      return node;
    };
    svg.style.setProperty('--motif-color', motifDraft.color);
    svg.style.setProperty('--motif-width', String(motifDraft.width));
    svg.appendChild(make('circle', { cx: 50, cy: 50, r: 47, class: 'motif__guide' }));
    const sector = (Math.PI * 2) / motifDraft.symmetry;
    const start = -sector / 2;
    const end = sector / 2;
    const x1 = 50 + 47 * Math.cos(start), y1 = 50 + 47 * Math.sin(start);
    const x2 = 50 + 47 * Math.cos(end), y2 = 50 + 47 * Math.sin(end);
    svg.appendChild(make('path', {
      d: `M50 50 L${x1} ${y1} A47 47 0 0 1 ${x2} ${y2} Z`,
      class: 'motif__wedge',
    }));
    if (motifDraft.points.length >= 2) {
      try {
        const paths = expandMotif(motifDraft);
        for (const path of paths) {
          svg.appendChild(make('polyline', {
            points: path.map(([x, y]) => `${x * 100},${y * 100}`).join(' '),
            class: 'motif__path',
          }));
        }
      } catch { /* An incomplete draft remains editable; only valid motifs render. */ }
    }
    const seedSector = (Math.PI * 2) / motifDraft.symmetry;
    for (let index = 0; index < motifDraft.points.length; index++) {
      const [radius, fraction] = motifDraft.points[index];
      const angle = -seedSector / 2 + fraction * seedSector;
      const x = 0.5 + radius * Math.cos(angle) * 0.5;
      const y = 0.5 + radius * Math.sin(angle) * 0.5;
      svg.appendChild(make('circle', {
        cx: x * 100, cy: y * 100, r: motifSelectedPoint === index ? 2.8 : 1.7,
        class: `motif__seed-point${motifSelectedPoint === index ? ' is-selected' : ''}`,
      }));
    }
    el('motif-point-count').textContent = t('motif.points', { count: i18n.num(motifDraft.points.length) });
    el('motif-undo').disabled = !motifHistory.canUndo();
    el('motif-redo').disabled = !motifHistory.canRedo();
    el('motif-remove-point').disabled = motifSelectedPoint === null;
    let code = '';
    try { code = encodeMotifCode(motifDraft); } catch { /* Wait for a valid seed. */ }
    el('motif-code').value = code;
    const saveButton = document.querySelector('[data-action="motif-save"]');
    if (saveButton) saveButton.disabled = !code;
    const copyButton = document.querySelector('[data-action="motif-copy"]');
    if (copyButton) copyButton.disabled = !code;
  }

  function commitMotifPoints(points) {
    motifSelectedPoint = null;
    motifDraft.points = points.slice(0, 40).map(([radius, angle]) => [radius, angle]);
    motifHistory.commit(JSON.stringify(motifDraft.points));
    renderMotifPreview();
  }

  function addMotifPoint() {
    if (motifDraft.points.length >= 40) { motifNotice(t('motif.invalid')); return; }
    const index = motifDraft.points.length + 1;
    const radius = 0.15 + 0.78 * ((index * 0.61803398875) % 1);
    const angle = 0.04 + 0.92 * ((index * 0.41421356237) % 1);
    commitMotifPoints([...motifDraft.points, [Number(radius.toFixed(4)), Number(angle.toFixed(4))]]);
  }

  function restoreMotifPoints(snapshot) {
    if (snapshot === null) return;
    motifSelectedPoint = null;
    try {
      const serialized = Array.isArray(snapshot) ? snapshot[0] : snapshot;
      if (typeof serialized !== 'string') return;
      const points = JSON.parse(serialized);
      if (!Array.isArray(points)) return;
      motifDraft.points = points;
      renderMotifPreview();
    } catch { /* Ignore corrupt local editor history. */ }
  }

  function undoMotif() { restoreMotifPoints(motifHistory.undo()); }
  function redoMotif() { restoreMotifPoints(motifHistory.redo()); }
  function removeSelectedMotifPoint() {
    if (motifSelectedPoint === null) return;
    const next = motifDraft.points.filter((_, index) => index !== motifSelectedPoint);
    commitMotifPoints(next);
    motifNotice(t('motif.pointRemoved'));
  }

  function renderSavedMotifs() {
    const list = el('motif-saved-list');
    list.replaceChildren();
    const saved = store.savedMotifs();
    if (!saved.length) {
      const empty = document.createElement('p');
      empty.className = 'studio__empty';
      empty.textContent = t('motif.noSaved');
      list.appendChild(empty);
      return;
    }
    for (const entry of saved) {
      const row = document.createElement('article');
      row.className = 'studio-saved-row';
      const body = document.createElement('div');
      body.className = 'studio-saved-row__body';
      const title = document.createElement('strong');
      title.textContent = entry.name;
      const meta = document.createElement('small');
      meta.textContent = entry.createdAt ? new Date(entry.createdAt).toLocaleDateString(i18n.lang === 'fa' ? 'fa-IR' : 'en-US') : '';
      body.append(title, meta);
      const actions = document.createElement('div');
      actions.className = 'studio-saved-row__actions';
      const load = document.createElement('button');
      load.type = 'button';
      load.className = 'btn btn--ghost';
      load.textContent = t('motif.load');
      load.addEventListener('click', () => loadMotif(entry.code));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn--ghost';
      remove.textContent = t('motif.remove');
      remove.addEventListener('click', () => {
        if (store.removeMotif(entry.id)) renderSavedMotifs();
        else motifNotice(t('motif.saveError'));
      });
      actions.append(load, remove);
      row.append(body, actions);
      list.appendChild(row);
    }
  }

  function loadMotif(code) {
    const decoded = decodeMotifCode(code);
    if (!decoded.ok) { motifNotice(t('motif.invalid')); return; }
    motifDraft = decoded.motif;
    motifSelectedPoint = null;
    el('motif-symmetry').value = String(motifDraft.symmetry);
    el('motif-reflect').checked = motifDraft.reflect;
    el('motif-color').value = motifDraft.color;
    el('motif-width').value = String(motifDraft.width);
    motifHistory.reset([JSON.stringify(motifDraft.points)]);
    renderMotifPreview();
    motifNotice(t('motif.loaded'));
  }

  function saveMotif() {
    let code;
    try { code = encodeMotifCode(motifDraft); } catch { motifNotice(t('motif.invalid')); return; }
    const id = `motif-${hashString(code).toString(16)}`;
    const entry = {
      id,
      name: i18n.lang === 'fa' ? 'نقش من' : 'My motif',
      code,
      createdAt: new Date().toISOString(),
    };
    if (store.saveMotif(entry)) {
      renderSavedMotifs();
      motifNotice(t('motif.savedOk'));
    } else motifNotice(t('motif.saveError'));
  }

  async function copyMotifCode() {
    const field = el('motif-code');
    if (!field.value) return;
    field.focus();
    field.select();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(field.value);
        motifNotice(t('motif.copied'));
        return;
      }
    } catch { /* Manual selection remains available. */ }
    motifNotice(t('motif.copyFallback'));
  }

  function importMotif() {
    const code = el('motif-import-code').value.trim();
    const decoded = decodeMotifCode(code);
    if (!decoded.ok) { motifNotice(t('motif.invalid')); return; }
    loadMotif(code);
    el('motif-import-code').value = '';
  }

  function createPuzzleFromCurrentMotif() {
    let code;
    try { code = encodeMotifCode(motifDraft); } catch { motifNotice(t('motif.invalid')); return; }
    const size = Number(el('motif-board-size').value);
    const colors = Number(el('motif-board-colors').value);
    const result = createPuzzleFromMotif(motifDraft, {
      w: size, h: size, colors, seed: hashString(code), budgetMs: 1200,
    });
    if (!result.ok) {
      motifNotice(result.error || t('motif.convertError'));
      return;
    }
    el('studio-size').value = String(size);
    el('studio-colors').value = String(colors);
    el('studio-walls').value = 'none';
    renderStudioWallGrid(true);
    showStudioResult(result.level, result.code, result.quality);
    renderStudioSaved();
    showScreen('studio');
    studioNotice(t('motif.converted'));
  }

  function openMotifLab() {
    renderSavedMotifs();
    renderMotifPreview();
    showScreen('motif');
  }

  function openAchievements() {
    const summary = store.achievementSummary();
    const rows = summary.achievements.map((achievement) => {
      const title = i18n.lang === 'fa' ? achievement.fa : achievement.en;
      const description = i18n.lang === 'fa' ? achievement.descriptionFa : achievement.descriptionEn;
      return `<div class="achievement-row ${achievement.unlocked ? 'is-unlocked' : 'is-locked'}">
        <span class="achievement-row__icon">${achievement.unlocked ? '✦' : '◇'}</span>
        <span class="achievement-row__body"><b>${title}</b><small>${description}</small></span>
        <span class="achievement-row__status">${achievement.unlocked ? t('achievements.unlocked') : t('achievements.locked')}</span>
      </div>`;
    }).join('');
    openModal(`<h3>${t('achievements.title')}</h3>
      <div class="achievement-summary">
        <strong>${i18n.num(summary.xp)} XP</strong>
        <span>${t('achievements.progress', { done: i18n.num(summary.unlocked.length), total: i18n.num(summary.achievements.length) })}</span>
      </div>
      <div class="achievement-list">${rows}</div>
      <div class="modal__actions"><button class="btn btn--primary" data-close>${t('settings.close')}</button></div>`);
  }

  /* ── settings & help ─────────────────────────────── */
  function openHelp() {
    openModal(`
      <h3>${t('help.title')}</h3>
      <ul>
        <li>${t('help.p1')}</li>
        <li>${t('help.p2')}</li>
        <li>${t('help.p3')}</li>
        <li>${t('help.p4')}</li>
      </ul>
      <p>${t('help.keyboard')}</p>
      <div class="modal__actions"><button class="btn btn--primary" data-close>${t('settings.close')}</button></div>
    `);
  }

  function openSettings() {
    const lang = store.getSetting('lang', 'fa');
    const theme = store.getSetting('theme', 'dark');
    const sound = store.getSetting('sound', true);
    const haptics = store.getSetting('haptics', true);
    openModal(`
      <h3>${t('settings.title')}</h3>
      <div class="settings-row">
        <span>${t('settings.language')}</span>
        <div class="segmented" data-seg="lang">
          <button data-val="fa" class="${lang === 'fa' ? 'is-active' : ''}">فارسی</button>
          <button data-val="en" class="${lang === 'en' ? 'is-active' : ''}">English</button>
        </div>
      </div>
      <div class="settings-row">
        <span>${t('settings.theme')}</span>
        <div class="segmented" data-seg="theme">
          <button data-val="dark" class="${theme === 'dark' ? 'is-active' : ''}">${t('settings.dark')}</button>
          <button data-val="light" class="${theme === 'light' ? 'is-active' : ''}">${t('settings.light')}</button>
        </div>
      </div>
      <div class="settings-row">
        <span>${t('settings.sound')}</span>
        <div class="segmented" data-seg="sound">
          <button data-val="on" class="${sound ? 'is-active' : ''}">${t('settings.on')}</button>
          <button data-val="off" class="${sound ? '' : 'is-active'}">${t('settings.off')}</button>
        </div>
      </div>
      <div class="settings-row">
        <span>${t('settings.haptics')}</span>
        <div class="segmented" data-seg="haptics">
          <button data-val="on" class="${haptics ? 'is-active' : ''}">${t('settings.on')}</button>
          <button data-val="off" class="${haptics ? '' : 'is-active'}">${t('settings.off')}</button>
        </div>
      </div>
      <div class="settings-row settings-row--backup">
        <span>${t('settings.backup')}</span>
        <div class="settings-row__actions">
          <button class="btn btn--ghost" data-act="export-backup">${t('settings.export')}</button>
          <button class="btn btn--ghost" data-act="import-backup">${t('settings.import')}</button>
        </div>
      </div>
      <div class="settings-row">
        <span>${t('settings.reset')}</span>
        <button class="btn btn--ghost" data-act="reset-progress" style="flex:0;min-width:0;padding:8px 14px">${t('settings.reset')}</button>
      </div>
      <div class="modal__actions"><button class="btn btn--primary" data-close>${t('settings.close')}</button></div>
    `);

    modalBody.querySelectorAll('.segmented').forEach((seg) => {
      seg.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          const kind = seg.dataset.seg;
          const value = btn.dataset.val;
          seg.querySelectorAll('button').forEach((b) => b.classList.remove('is-active'));
          btn.classList.add('is-active');
          if (kind === 'lang') {
            i18n.setLang(value);
            renderMenu();
            renderLevels(currentChapter);
            if (level) el('game-name').textContent = t(`level.${level.id}.name`, level.name);
            renderTutorialCoach();
          } else if (kind === 'theme') {
            store.setSetting('theme', value);
            applyTheme();
          } else if (kind === 'sound') {
            store.setSetting('sound', value === 'on');
            updateSoundIcon();
          } else if (kind === 'haptics') {
            store.setSetting('haptics', value === 'on');
          }
        });
      });
    });

    modalBody.querySelector('[data-act="export-backup"]').addEventListener('click', () => {
      const backup = store.exportData();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `gereh-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      toastMessage('toast.backupExported');
    });
    modalBody.querySelector('[data-act="import-backup"]').addEventListener('click', () => {
      el('backup-file').click();
    });
    modalBody.querySelector('[data-act="reset-progress"]').addEventListener('click', () => {
      modalBody.querySelector('[data-act="reset-progress"]').textContent = t('settings.resetConfirm');
      modalBody.querySelector('[data-act="reset-progress"]').onclick = () => {
        store.reset();
        renderMenu();
        renderLevels(currentChapter);
        closeModal();
      };
    });
  }

  /* ── chrome ──────────────────────────────────────── */
  function applyTheme() {
    const theme = store.getSetting('theme', 'dark');
    document.documentElement.dataset.theme = theme;
    // Tell Android WebView which native control palette is intentional; this prevents
    // automatic darkening from inverting the app's carefully paired text/background colors.
    document.documentElement.style.colorScheme = theme;
    const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (colorSchemeMeta) colorSchemeMeta.setAttribute('content', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0b1120' : '#f3ead9');
    el('theme-icon').textContent = theme === 'dark' ? '☾' : '☀';
  }

  function updateSoundIcon() {
    const on = store.getSetting('sound', true);
    el('sound-icon').textContent = on ? '♪' : '✕';
    el('btn-sound').classList.toggle('is-off', !on);
  }

  el('btn-home').addEventListener('click', () => {
    renderMenu();
    showScreen('menu');
  });
  el('btn-lang').addEventListener('click', () => {
    i18n.toggle();
    renderMenu();
    renderLevels(currentChapter);
    if (level) el('game-name').textContent = t(`level.${level.id}.name`, level.name);
    renderTutorialCoach();
    updateSoundIcon();
    if (document.querySelector('[data-screen="daily"]').classList.contains('is-active')) {
      renderDailyHub();
    }
    if (document.querySelector('[data-screen="studio"]').classList.contains('is-active')) {
      renderStudioWallGrid(false);
      if (studioCurrent) showStudioResult(studioCurrent, el('studio-code').value);
    }
    if (document.querySelector('[data-screen="motif"]').classList.contains('is-active')) {
      renderMotifPreview();
      renderSavedMotifs();
    }
  });
  el('btn-theme').addEventListener('click', () => {
    store.setSetting('theme', store.getSetting('theme', 'dark') === 'dark' ? 'light' : 'dark');
    applyTheme();
  });
  el('btn-sound').addEventListener('click', () => {
    store.setSetting('sound', !store.getSetting('sound', true));
    updateSoundIcon();
    if (store.getSetting('sound', true)) {
      audio.resume();
      audio.place(0);
    }
  });
  el('btn-help').addEventListener('click', openHelp);
  el('backup-file').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const backup = JSON.parse(await file.text());
      if (!store.importData(backup)) throw new Error('invalid backup');
      i18n.setLang(store.getSetting('lang', 'fa'));
      applyTheme();
      updateSoundIcon();
      renderMenu();
      renderLevels(currentChapter);
      toastMessage('toast.backupImported');
      closeModal();
    } catch {
      toastMessage('toast.backupInvalid');
    }
  });
  el('btn-settings').addEventListener('click', openSettings);
  el('motif-symmetry').addEventListener('change', () => { motifDraft.symmetry = Number(el('motif-symmetry').value); renderMotifPreview(); });
  el('motif-reflect').addEventListener('change', () => { motifDraft.reflect = el('motif-reflect').checked; renderMotifPreview(); });
  el('motif-color').addEventListener('change', () => { motifDraft.color = el('motif-color').value; renderMotifPreview(); });
  el('motif-width').addEventListener('input', () => { motifDraft.width = Number(el('motif-width').value); renderMotifPreview(); });
  el('motif-preview').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      addMotifPoint();
    }
  });
  el('motif-preview').addEventListener('click', (event) => {
    const rect = el('motif-preview').getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    const dx = x - 0.5, dy = y - 0.5;
    const radius = Math.hypot(dx, dy) * 2;
    const sector = (Math.PI * 2) / motifDraft.symmetry;
    const angle = Math.atan2(dy, dx);
    const fraction = (angle + sector / 2) / sector;
    const hit = motifDraft.points.findIndex(([r, a]) => {
      const theta = -sector / 2 + a * sector;
      const px = 0.5 + r * Math.cos(theta) * 0.5;
      const py = 0.5 + r * Math.sin(theta) * 0.5;
      return Math.hypot(px - x, py - y) < 0.065;
    });
    if (motifSelectedPoint !== null) {
      if (hit >= 0 && hit !== motifSelectedPoint) {
        motifSelectedPoint = hit;
        renderMotifPreview();
        motifNotice(t('motif.pointSelected'));
        return;
      }
      if (radius < 0.08 || radius > 0.95 || fraction <= 0.02 || fraction >= 0.98) {
        motifSelectedPoint = null;
        renderMotifPreview();
        return;
      }
      const next = motifDraft.points.map((point, index) => index === motifSelectedPoint
        ? [Number(radius.toFixed(4)), Number(fraction.toFixed(4))]
        : point);
      commitMotifPoints(next);
      motifNotice(t('motif.pointMoved'));
      return;
    }
    if (hit >= 0) {
      motifSelectedPoint = hit;
      renderMotifPreview();
      motifNotice(t('motif.pointSelected'));
      return;
    }
    if (motifDraft.points.length >= 40 || radius < 0.08 || radius > 0.95 ||
        fraction <= 0.02 || fraction >= 0.98) return;
    commitMotifPoints([...motifDraft.points, [Number(radius.toFixed(4)), Number(fraction.toFixed(4))]]);
  });
  el('studio-size').addEventListener('change', () => {
    studioCurrent = null;
    el('studio-result').hidden = true;
    renderStudioWallGrid(true);
  });
  el('studio-walls').addEventListener('change', () => {
    studioCurrent = null;
    el('studio-result').hidden = true;
    renderStudioWallGrid(true);
  });
  el('studio-wall-grid').addEventListener('click', (event) => {
    const cell = event.target.closest('[data-studio-cell]');
    if (!cell || cell.disabled) return;
    const [x, y] = cell.dataset.studioCell.split(',').map(Number);
    const size = Number(el('studio-size').value);
    const key = `${x},${y}`;
    const nextWalls = new Set(studioWalls);
    if (nextWalls.has(key)) {
      nextWalls.delete(key);
    } else {
      if (nextWalls.size >= Math.floor(size * size / 3)) {
        studioNotice(t('studio.tooManyWalls'));
        return;
      }
      nextWalls.add(key);
    }
    studioWallHistory.commit([...nextWalls]);
    studioWalls = nextWalls;
    studioWallsEdited = true;
    studioCurrent = null;
    el('studio-result').hidden = true;
    renderStudioWallGrid(false);
  });

  document.addEventListener('click', (event) => {
    // WebViews can retarget delegated clicks to nested SVG/text descendants.
    // Resolve the actionable ancestor through the composed path first, then
    // fall back to a guarded closest() lookup instead of assuming target is Element.
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    const trigger = path.find((node) =>
      node && node.nodeType === 1 && typeof node.matches === 'function' && node.matches('[data-action]')
    ) || (
      event.target && event.target.nodeType === 1
        ? event.target.closest?.('[data-action]')
        : event.target?.parentElement?.closest?.('[data-action]')
    );
    if (!trigger || !document.contains(trigger)) return;
    const action = trigger.dataset.action;
    if (action === 'studio') {
      renderStudioSaved();
      renderStudioWallGrid(false);
      showScreen('studio');
    } else if (action === 'motif-lab') {
      openMotifLab();
    } else if (action === 'motif-back') {
      renderStudioSaved();
      showScreen('studio');
    } else if (action === 'motif-add-point') {
      addMotifPoint();
    } else if (action === 'motif-undo') {
      undoMotif();
    } else if (action === 'motif-redo') {
      redoMotif();
    } else if (action === 'motif-clear') {
      commitMotifPoints([]);
    } else if (action === 'motif-remove-point') {
      removeSelectedMotifPoint();
    } else if (action === 'motif-convert') {
      createPuzzleFromCurrentMotif();
    } else if (action === 'motif-save') {
      saveMotif();
    } else if (action === 'motif-copy') {
      copyMotifCode();
    } else if (action === 'motif-import') {
      importMotif();
    } else if (action === 'studio-wall-undo') {
      undoStudioWalls();
    } else if (action === 'studio-wall-redo') {
      redoStudioWalls();
    } else if (action === 'studio-generate') {
      generateStudioPuzzle();
    } else if (action === 'studio-play') {
      if (studioCurrent) startLevel(-1, 'studio', studioCurrent);
    } else if (action === 'studio-save') {
      saveStudioPuzzle();
    } else if (action === 'studio-copy') {
      copyStudioCode();
    } else if (action === 'studio-share') {
      shareStudioCode();
    } else if (action === 'studio-import') {
      importStudioPuzzle();
    } else if (action === 'tutorial') {
      startLevel(-1, 'tutorial', createTutorialLevel());
    } else if (action === 'tutorial-skip') {
      store.setSetting('tutorialSeen', true);
      renderMenu();
      showScreen('menu');
    } else if (action === 'play') {
      startLevel(nextLevelIndex(), 'campaign');
    } else if (action === 'levels') {
      renderLevels();
      showScreen('levels');
    } else if (action === 'daily') {
      openDailyHub();
    } else if (action === 'sandbox') {
      startSandbox();
    } else if (action === 'achievements') {
      openAchievements();
    } else if (action === 'back-to-menu') {
      renderMenu();
      showScreen('menu');
    } else if (action === 'back-to-levels') {
      if (mode === 'studio') { renderStudioSaved(); showScreen('studio'); }
      else if (mode === 'daily') { openDailyHub(); }
      else if (mode === 'tutorial') { renderMenu(); showScreen('menu'); }
      else { renderLevels(); showScreen('levels'); }
    } else if (action === 'undo') {
      doUndo();
    } else if (action === 'redo') {
      doRedo();
    } else if (action === 'hint') {
      doHint();
    } else if (action === 'reset') {
      doReset();
    }
  });

  function handleBack() {
    if (!modal.hidden) {
      closeModal();
      return true;
    }
    if (document.querySelector('[data-screen="game"]').classList.contains('is-active')) {
      if (mode === 'studio') { renderStudioSaved(); showScreen('studio'); }
      else if (mode === 'daily') { openDailyHub(); }
      else if (mode === 'tutorial') { renderMenu(); showScreen('menu'); }
      else { renderLevels(); showScreen('levels'); }
      return true;
    }
    if (document.querySelector('[data-screen="daily"]').classList.contains('is-active')) {
      renderMenu();
      showScreen('menu');
      return true;
    }
    if (document.querySelector('[data-screen="studio"]').classList.contains('is-active')) {
      renderMenu();
      showScreen('menu');
      return true;
    }
    if (document.querySelector('[data-screen="levels"]').classList.contains('is-active')) {
      renderMenu();
      showScreen('menu');
      return true;
    }
    return false;
  }

  document.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === 'escape') {
      handleBack();
      return;
    }
    if (!document.querySelector('[data-screen="game"]').classList.contains('is-active')) return;
    if (key === 'z') doUndo();
    else if (key === 'r') doReset();
    else if (key === 'h') doHint();
  });

  window.addEventListener('resize', () => {
    if (!level) return;
    resizeBoard();
  });

  document.addEventListener('visibilitychange', () => {
    const gameActive = document.querySelector('[data-screen="game"]').classList.contains('is-active');
    if (document.hidden && startedAt && !won) {
      elapsed = performance.now() - startedAt;
      startedAt = 0;
      updateHud();
    } else if (!document.hidden && gameActive && elapsed > 0 && !startedAt && !won) {
      startedAt = performance.now() - elapsed;
    }
  });

  /* ── boot ────────────────────────────────────────── */
  applyTheme();
  updateSoundIcon();
  el('app-version').textContent = 'v' + VERSION;
  i18n.apply();
  renderMenu();
  renderLevels(1);
  showScreen('menu');

  return {
    store,
    i18n,
    renderer,
    get state() {
      return state;
    },
    get level() {
      return level;
    },
    startLevel,
    renderLevels,
    handleBack,
  };
}

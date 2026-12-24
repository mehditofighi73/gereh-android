import { LEVELS, CHAPTERS } from './data/levels.js';
import { MIRROR_LEVELS, MIRROR_VARIANTS } from './data/mirror-levels.js';
import { partnerColorOf } from './core/symmetry.js';
import { normalizeLevel } from './core/level.js';
import { generateLevel } from './core/generator.js';
import { createBonusLevel } from './core/bonus.js';
import { resolveHint } from './core/hint.js';
import { launchBonusGame } from './core/bonus-launch.js';
import { getDailyDifficultyProfile } from './core/adaptive.js';
import { hashString } from './core/rng.js';
import {
  createState,
  pressCell,
  dragTo,
  endStroke,
  undo,
  redo,
  resetStrands,
  isColorComplete,
  reopenStroke,
  applyStrandCompletion,
} from './core/state.js';
import { interpolateCellPath } from './core/drag-path.js';
import { checkSolved } from './core/validate.js';
import { createRenderer } from './render/renderer.js';
import { getActiveTheme, STRAND_COLORS } from './render/theme.js';
import { GALLERY_TILES, medallionSvg } from './data/gallery.js';
import { SHAMSA_PALETTES, SHAMSA_FOLDS, buildVictoryShamsaSvg } from './core/shamsa.js';
import { createShamsaStudio } from './render/shamsa-canvas.js';
import {
  TUTORIAL_STEPS,
  getTutorialStep,
  createTutorialLevel,
  applyTutorialInitialState,
  evaluateTutorialStep,
} from './core/tutorial.js';
import { contrastInkForHex } from './render/patterns.js';
import { createI18n } from './i18n.js';
import { refreshSettingsLanguage } from './ui/settings-language.js';
import { createStore } from './store.js';
import { createAudio } from './audio.js';
import { VERSION } from './version.js';
import { fetchLatestAndroidRelease, findLatestAndroidAsset, compareVersions } from './core/release-update.js';
import { triggerHaptic, isNative, shareTextFile, GerehUpdater } from './native.js';
import { exportBackupFile, downloadTextFile, isShareCancelled } from './backup-export.js';
import { actionTrigger } from './ui/action-target.js';
import { pickKnowledgeQuestion, getKnowledgeCategoryProgress } from './core/knowledge-quiz.js';
import KNOWLEDGE_DATA from './data/knowledge-questions.json' with { type: 'json' };

const el = (id) => document.getElementById(id);

const AVATAR_GLYPHS = Object.freeze({
  default: '♙',
  'avatar-rosette': '✺',
  'avatar-master': '✦',
  'avatar-wave': '≋',
  'avatar-observer': '◉',
  'avatar-throne': '♛',
});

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
  const shamsaCanvas = el('shamsa-canvas');
  const shamsaToastEl = el('shamsa-toast');
  const tutorialCanvas = el('tutorial-canvas');
  let shamsaStudio = null;
  let shamsaInitialized = false;
  let activeShamsaPalette = 0;
  let activeShamsaColor = 0;
  let tutorialRenderer = tutorialCanvas ? createRenderer(tutorialCanvas) : null;
  let tutorialInitialized = false;
  let tutorialStepIndex = 0;
  let tutorialLevel = null;
  let tutorialState = null;
  let tutorialRaf = null;
  let tutorialLastFrame = 0;
  let tutorialDragging = false;
  let tutorialLastCell = -1;
  let tutorialTracker = { retracted: false, undone: false };
  let tutorialComplete = false;

  let level = null;
  let state = null;
  let mode = 'campaign';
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
  let currentMirrorVariant = 'full';
  let mirrorLevelIndex = 0;
  let symmetryViolations = [];
  let won = false;
  let knowledgeHintUsed = false;
  let activeKnowledgeQuestion = null;
  let activeKnowledgeCategory = null;
  let knowledgeDeadline = 0;

  /* ── helpers ─────────────────────────────────────── */
  const t = (key, vars) => i18n.t(key, vars);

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
    if (name === 'shamsa') {
      openShamsaStudio();
    } else if (shamsaStudio) {
      shamsaStudio.stop();
    }
    if (name === 'tutorial') {
      startTutorialLoop();
    } else {
      stopTutorialLoop();
    }
  }

  function haptic(kind) {
    if (store.getSetting('haptics', true)) triggerHaptic(kind);
  }

  function toastMessage(key, vars) {
    toast.textContent = t(key, vars);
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
    if (timerId) clearInterval(timerId);
    timerId = null;
    knowledgeDeadline = 0;
    activeKnowledgeQuestion = null;
    activeKnowledgeCategory = null;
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
    if (xp) xp.textContent = t('menu.xp', { xp: i18n.num(achievements.xp) });
    const profile = store.playerProfile();
    const cosmetics = store.getCosmetics();
    const levelLabel = el('menu-level');
    const avatar = el('menu-avatar');
    const galleryBadge = el('menu-gallery');
    const mirrorBadge = el('menu-mirror');
    if (levelLabel) levelLabel.textContent = t('profile.level', { level: i18n.num(profile.level) });
    if (avatar) avatar.textContent = AVATAR_GLYPHS[cosmetics.avatar] || AVATAR_GLYPHS.default;
    if (galleryBadge) {
      galleryBadge.textContent = `${i18n.num(achievements.completedChapters.length)}/${i18n.num(GALLERY_TILES.length)}`;
    }
    if (mirrorBadge) {
      const mirrorDone = MIRROR_LEVELS.filter((def) => store.isMirrorDone(def.id)).length;
      mirrorBadge.textContent = `${i18n.num(mirrorDone)}/${i18n.num(MIRROR_LEVELS.length)}`;
    }

    const nextIdx = nextLevelIndex();
    const nextDef = LEVELS[nextIdx];
    const nextTitle = el('menu-next-title');
    const nextMeta = el('menu-next-meta');
    if (nextDef && nextTitle && nextMeta) {
      const ch = CHAPTERS.find((c) => c.id === nextDef.chapter);
      const chName = ch ? t(`chapter.${ch.id}.name`, ch.name) : '';
      nextTitle.textContent = `${i18n.num(nextIdx + 1)}. ${t(`level.${nextDef.id}.name`, nextDef.name)}`;
      nextMeta.textContent = `${chName} · ${i18n.num(nextDef.w)}×${i18n.num(nextDef.h)} · ${t('game.colours', { n: i18n.num(nextDef.colors) })}`;
    }

    const menuBar = el('menu-progress-fill');
    const pct = totals.total ? Math.round((totals.done / totals.total) * 100) : 0;
    if (menuBar) menuBar.style.transform = `scaleX(${Math.max(0, Math.min(1, pct / 100))})`;

    const items = [
      `<span><b>${i18n.num(totals.done)}</b>/${i18n.num(totals.total)}</span>`,
      `<span><b>${i18n.num(totals.stars)}</b> ★</span>`,
      `<span><b>${i18n.num(achievements.unlocked.length)}</b> ${i18n.lang === 'fa' ? 'نشان' : 'badges'}</span>`,
    ];
    if (streak) {
      items.push(`<span><b>${i18n.num(streak)}</b> ${t('menu.statStreak', { days: '' }).replace(/\{days\}/, '').trim()}</span>`);
    }
    stats.innerHTML = items.join('<span class="stat-sep" aria-hidden="true">·</span>');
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
      const chLevels = LEVELS.filter((def) => def.chapter === ch.id);
      const chDone = chLevels.filter((def) => store.isLevelDone(def.id)).length;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `chip chapter-chip chapter-chip--${ch.id}` + (ch.id === chapterId ? ' is-active' : '');
      chip.innerHTML = `<span>${escapeHtml(t(`chapter.${ch.id}.name`, ch.name))}</span><span class="chip__count">${i18n.num(chDone)}/${i18n.num(chLevels.length)}</span>`;
      chip.addEventListener('click', () => renderLevels(ch.id));
      tabs.appendChild(chip);
    });

    const chapter = CHAPTERS.find((c) => c.id === chapterId) || CHAPTERS[0];
    el('chapter-note').textContent = t(`chapter.${chapter.id}.blurb`, chapter.blurb);

    const activeLevels = LEVELS.filter((def) => def.chapter === chapterId);
    const activeDone = activeLevels.filter((def) => store.isLevelDone(def.id)).length;
    const activeStars = activeLevels.reduce((sum, def) => sum + (store.levelResult(def.id)?.stars || 0), 0);
    const chStats = el('chapter-stats');
    if (chStats) {
      chStats.innerHTML = `<span>${t('levels.chapterProgress', { done: i18n.num(activeDone), total: i18n.num(activeLevels.length) })}</span><span class="stat-sep" aria-hidden="true">·</span><span>${i18n.num(activeStars)} / ${i18n.num(activeLevels.length * 3)} ★</span>`;
    }
    const chFill = el('chapter-progress-fill');
    if (chFill) {
      const ratio = activeLevels.length ? activeDone / activeLevels.length : 0;
      chFill.style.transform = `scaleX(${Math.max(0, Math.min(1, ratio))})`;
    }

    const grid = el('level-grid');
    grid.className = `level-grid level-grid--chapter-${chapter.id}`;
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
      cell.innerHTML = `<span class="level-cell__pips">${pips}</span><span class="level-cell__size">${i18n.num(def.w)}×${i18n.num(def.h)}</span><span class="level-cell__num">${i18n.num(i + 1)}</span>${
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

  /* ── mirror symmetry select ─────────────────────── */
  function renderMirrorLevels(variantId = currentMirrorVariant) {
    currentMirrorVariant = MIRROR_VARIANTS.some((v) => v.id === variantId) ? variantId : MIRROR_VARIANTS[0].id;
    const tabs = el('mirror-tabs');
    if (!tabs) return;
    tabs.innerHTML = '';
    MIRROR_VARIANTS.forEach((variant) => {
      const list = MIRROR_LEVELS.filter((def) => def.symmetry?.variant === variant.id);
      const doneCount = list.filter((def) => store.isMirrorDone(def.id)).length;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.role = 'tab';
      chip.className = 'chip' + (variant.id === currentMirrorVariant ? ' is-active' : '');
      chip.setAttribute('aria-selected', String(variant.id === currentMirrorVariant));
      chip.innerHTML = `<span>${escapeHtml(t(variant.titleKey))}</span><span class="chip__count">${i18n.num(doneCount)}/${i18n.num(list.length)}</span>`;
      chip.addEventListener('click', () => renderMirrorLevels(variant.id));
      tabs.appendChild(chip);
    });

    const activeVariant = MIRROR_VARIANTS.find((v) => v.id === currentMirrorVariant) || MIRROR_VARIANTS[0];
    const noteEl = el('mirror-note');
    if (noteEl) noteEl.textContent = t(activeVariant.blurbKey);

    const activeList = MIRROR_LEVELS.filter((def) => def.symmetry?.variant === currentMirrorVariant);
    const activeDone = activeList.filter((def) => store.isMirrorDone(def.id)).length;
    const activeStars = activeList.reduce((sum, def) => sum + (store.mirrorResult(def.id)?.stars || 0), 0);
    const statsEl = el('mirror-stats');
    if (statsEl) {
      statsEl.innerHTML = `<span>${t('mirror.progress', { done: i18n.num(activeDone), total: i18n.num(activeList.length) })}</span><span class="stat-sep" aria-hidden="true">·</span><span>${i18n.num(activeStars)} / ${i18n.num(activeList.length * 3)} ★</span>`;
    }
    const fillEl = el('mirror-progress-fill');
    if (fillEl) {
      const ratio = activeList.length ? activeDone / activeList.length : 0;
      fillEl.style.transform = `scaleX(${Math.max(0, Math.min(1, ratio))})`;
    }

    const grid = el('mirror-grid');
    if (!grid) return;
    grid.innerHTML = '';
    MIRROR_LEVELS.forEach((def, idx) => {
      if (def.symmetry?.variant !== currentMirrorVariant) return;
      const cell = document.createElement('button');
      cell.type = 'button';
      const done = store.isMirrorDone(def.id);
      const axisLabel = def.symmetry.axis === 'vertical' ? t('mirror.axis.vertical') : t('mirror.axis.horizontal');
      const axisGlyph = def.symmetry.axis === 'vertical' ? '┃' : '━';
      const pips = Array.from({ length: 5 }, (_, k) => `<i class="${k < def.difficulty ? 'on' : ''}"></i>`).join('');
      const localNum = activeList.findIndex((item) => item.id === def.id) + 1;
      cell.className = 'level-cell' + (done ? ' is-done' : '');
      cell.title = `${t(`level.${def.id}.name`, def.name)} · ${axisLabel}`;
      cell.innerHTML = `<span class="level-cell__pips">${pips}</span><span class="mirror-cell__axis" aria-hidden="true">${axisGlyph}</span><span class="level-cell__size">${i18n.num(def.w)}×${i18n.num(def.h)}</span><span class="level-cell__num">${i18n.num(localNum)}</span>${
        done ? `<span class="level-cell__stars">${'★'.repeat(store.mirrorResult(def.id)?.stars || 1)}</span>` : ''
      }`;
      cell.addEventListener('click', () => startMirrorLevel(idx));
      grid.appendChild(cell);
    });
  }

  function openMirrorIntro(onStart) {
    openModal(`
      <div class="mirror-intro__mark" aria-hidden="true">
        <svg viewBox="0 0 28 28" width="28" height="28">
          <line x1="14" y1="3" x2="14" y2="25" stroke="currentColor" stroke-width="1.8" stroke-dasharray="2.5 2.5"/>
          <path d="M5 9 L10.5 14 L5 19" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M23 9 L17.5 14 L23 19" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </div>
      <h3>${t('mirror.intro.title')}</h3>
      <p>${t('mirror.intro.body')}</p>
      <ul class="mirror-intro__list">
        <li>${t('mirror.intro.tip1')}</li>
        <li>${t('mirror.intro.tip2')}</li>
        <li>${t('mirror.intro.tip3')}</li>
      </ul>
      <div class="modal__actions">
        <button class="btn btn--primary" type="button" data-act="mirror-start">${t('mirror.intro.start')}</button>
      </div>
    `);
    modalBody.querySelector('[data-act="mirror-start"]')?.addEventListener('click', () => {
      store.setSetting('symmetryIntroSeen', true);
      closeModal();
      if (typeof onStart === 'function') onStart();
    });
  }

  function startMirrorLevel(index) {
    const def = MIRROR_LEVELS[index];
    if (!def) return;
    const launch = () => startLevel(index, 'mirror', def);
    if (!store.getSetting('symmetryIntroSeen', false)) {
      openMirrorIntro(launch);
      return;
    }
    launch();
  }

  /* ── game ────────────────────────────────────────── */
  let gameBaseMeta = '';

  function mirrorGameMeta(def, lvl) {
    const variantKey = `mirror.variant.${def.symmetry.variant}`;
    const axisKey = def.symmetry.axis === 'vertical' ? 'mirror.axis.vertical' : 'mirror.axis.horizontal';
    return `${t(variantKey)} · ${t(axisKey)} · ${t('game.colours', { n: i18n.num(lvl.colors) })}`;
  }

  function visualColorIndex(boardState, c) {
    const sym = boardState?.symmetry;
    if (!sym) return c;
    const partner = partnerColorOf(sym, c);
    return partner >= 0 ? Math.min(c, partner) : c;
  }

  function startLevel(index, kind = 'campaign', customDef = null) {
    const def = customDef || (kind === 'mirror' ? MIRROR_LEVELS[index] : LEVELS[index]);
    if (!def) return;
    levelIndex = index;
    if (kind === 'mirror') mirrorLevelIndex = index;
    mode = kind;
    level = normalizeLevel(def);
    state = createState(level);
    won = false;
    hint = null;
    symmetryViolations = [];
    knowledgeHintUsed = false;
    updateKnowledgeButton();
    elapsed = 0;
    startedAt = 0;

    el('game-name').textContent = t(`level.${def.id}.name`, def.name);
    if (kind === 'mirror' && def.symmetry) {
      gameBaseMeta = mirrorGameMeta(def, level);
    } else {
      const chapterMeta = CHAPTERS.find((c) => c.id === def.chapter);
      const chapterName = chapterMeta ? t(`chapter.${chapterMeta.id}.name`, chapterMeta.name) : '';
      const dailyTier = kind === 'daily' && def.adaptiveTier
        ? ` · ${t('adaptive.tier.' + def.adaptiveTier)}`
        : '';
      gameBaseMeta = (chapterName
        ? `${chapterName} · ${t('game.colours', { n: i18n.num(level.colors) })}`
        : t('game.colours', { n: i18n.num(level.colors) })) + dailyTier;
    }
    el('game-meta').textContent = gameBaseMeta;
    updateHud();
    showScreen('game');
    resizeBoard();
  }

  function updateHud() {
    if (!state) return;
    const timeEl = el('game-time');
    if (timeEl) {
      const zen = store.getSetting('zen', false);
      timeEl.hidden = zen;
      if (!zen) timeEl.textContent = formatTime(elapsed);
    }
    el('game-moves').textContent = i18n.num(state.moves);
    const undoBtn = document.querySelector('[data-action="undo"]');
    const redoBtn = document.querySelector('[data-action="redo"]');
    if (undoBtn) undoBtn.disabled = state.history.length === 0;
    if (redoBtn) redoBtn.disabled = state.future.length === 0;

    let playable = 0;
    let filled = 0;
    for (let i = 0; i < state.occupancy.length; i++) {
      if (state.walls[i]) continue;
      playable++;
      if (state.occupancy[i] >= 0) filled++;
    }
    const fillRatio = playable ? filled / playable : 0;
    const gameFill = el('game-progress-fill');
    if (gameFill) {
      gameFill.style.transform = `scaleX(${Math.max(0, Math.min(1, fillRatio))})`;
      gameFill.classList.toggle('is-complete', fillRatio >= 1 && won);
    }
    let completeStrands = 0;
    const strandStrip = el('strand-dots');
    const colorblind = store.getSetting('colorblind', false);
    const SWATCH_GLYPHS = ['●', '▲', '■', '◆', '+', '×', '★', '⬡', '▼', '○', '▬', '⬟'];
    const swatches = [];
    for (let c = 0; c < state.colors; c++) {
      const done = isColorComplete(state, c);
      if (done) completeStrands++;
      const visualC = visualColorIndex(state, c);
      const hex = STRAND_COLORS[visualC % STRAND_COLORS.length];
      const ink = contrastInkForHex(hex);
      const glyph = done ? '✓' : (colorblind ? SWATCH_GLYPHS[visualC % SWATCH_GLYPHS.length] : '');
      swatches.push(`<span class="strand-swatch${done ? ' is-done' : ''}${colorblind ? ' is-accessible' : ''}" style="--sw:${hex};color:${ink}">${glyph}</span>`);
    }
    if (strandStrip) {
      const html = swatches.join('');
      if (strandStrip.innerHTML !== html) strandStrip.innerHTML = html;
    }
    const pct = Math.round(fillRatio * 100);
    const metaText = `${gameBaseMeta} · ${t('game.strands', { done: i18n.num(completeStrands), total: i18n.num(state.colors) })} · ${i18n.num(pct)}%`;
    const metaEl = el('game-meta');
    if (metaEl && metaEl.textContent !== metaText) metaEl.textContent = metaText;
  }

  function formatTime(ms) {
    const total = Math.floor(ms / 1000);
    const m = Math.floor(total / 60);
    const s = total % 60;
    const str = m + ':' + String(s).padStart(2, '0');
    return i18n.lang === 'fa' ? str.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]) : str;
  }

  function activeRendererTheme() {
    return getActiveTheme(store.getSetting('theme', 'dark'), store.getCosmetics().theme);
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
        const cosmetics = store.getCosmetics();
        renderer.draw(state, activeRendererTheme(), {
          time: now,
          dt,
          hint,
          symmetryViolations,
          ornament: cosmetics.ornament,
          symbols: store.getSetting('symbols', true),
          colorblind: store.getSetting('colorblind', false),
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

  let lastDragCell = -1;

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
    const prefill = state.prefill[res.color];
    lastDragCell = prefill?.length ? prefill[prefill.length - 1] : cell;
    if (!startedAt) startedAt = performance.now();
  });

  function showDragError(res) {
    if (res.reason === 'foreign-dot') toastMessage('toast.foreign');
    else if (res.reason === 'wall') toastMessage('toast.wall');
    else if (res.reason === 'mirror-wall') toastMessage('toast.mirrorWall');
    else if (res.reason === 'mirror-bounds') toastMessage('toast.mirrorBounds');
    else if (res.reason === 'mirror-collision') toastMessage('toast.mirrorCollision');
    else if (res.reason === 'mirror-dot') toastMessage('toast.mirrorDot');
    else if (res.reason === 'complete') toastMessage('toast.locked');
    else playError();
  }

  canvas.addEventListener('pointermove', (event) => {
    if (!dragging || !state || !state.pending) return;
    const samples = typeof event.getCoalescedEvents === 'function'
      ? event.getCoalescedEvents()
      : [];
    const points = samples.length ? [...samples, event] : [event];
    for (const sample of points) {
      const target = cellFromEvent(sample);
      if (target < 0 || lastDragCell < 0) continue;
      const path = interpolateCellPath(lastDragCell, target, state.w);
      let blocked = false;
      for (const cell of path) {
        const color = state.pending.color;
        const wasSealed = state.sealed;
        reopenStroke(state, cell);
        const res = dragTo(state, cell);
        if (!res.ok) {
          if (res.reason === 'wall' || res.reason === 'mirror-wall') {
            if (!wasSealed && state.sealed) {
              toastMessage(res.reason === 'mirror-wall' ? 'toast.mirrorWall' : 'toast.wall');
            }
            // Keep the pointer's actual position so the next sample can move
            // around the obstacle without requiring the player to lift.
            lastDragCell = cell;
          } else {
            showDragError(res);
          }
          blocked = true;
          break;
        }
        lastDragCell = cell;
        if (!res.noop) {
          audio.place(color);
          if (isColorComplete(state, color)) {
            let doneCount = 0;
            for (let cc = 0; cc < state.colors; cc++) {
              if (isColorComplete(state, cc)) doneCount++;
            }
            audio.close(Math.max(0, doneCount - 1));
            renderer.spawnStrandBurst(state, color);
          }
          haptic('light');
          afterMove();
          if (won) break;
        }
      }
      if (won) break;
      if (blocked) continue;
    }
  });

  const stopDrag = () => {
    if (!state) return;
    dragging = false;
    lastDragCell = -1;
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
    renderer.bump(0.65);
    haptic('error');
  }

  function afterMove() {
    if (!state) return;
    const result = checkSolved(state);
    if (result.solved && !won) {
      symmetryViolations = [];
      win();
      return;
    }
    const allFilled = result.empty.length === 0;
    if (state.symmetry && allFilled && result.incomplete.length === 0 && result.symmetryValid === false) {
      symmetryViolations = result.symmetryViolations || [];
      toastMessage('toast.mirrorViolation');
      playError();
    } else {
      symmetryViolations = [];
      if (allFilled && result.incomplete.length) toastMessage('toast.full');
    }
    updateHud();
  }

  /* ── win ─────────────────────────────────────────── */
  function par() {
    if (!level) return 1;
    let total = 0;
    const countedPairs = new Set();
    for (let c = 0; c < level.colors; c++) {
      if (level.symmetry?.variant === 'full') {
        const partner = partnerColorOf(level.symmetry, c);
        const key = partner >= 0 ? `${Math.min(c, partner)}:${Math.max(c, partner)}` : String(c);
        if (countedPairs.has(key)) continue;
        countedPairs.add(key);
      }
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

  function buildSolvedPreviewSvg(boardState) {
    if (!boardState) return '';
    const cell = 14;
    const pad = 6;
    const w = boardState.w * cell + pad * 2;
    const h = boardState.h * cell + pad * 2;
    const paths = boardState.strands.map((strand, c) => {
      if (!strand || !strand.length) return '';
      const pts = strand.map((idx) => {
        const x = pad + (idx % boardState.w + 0.5) * cell;
        const y = pad + (Math.floor(idx / boardState.w) + 0.5) * cell;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ');
      const col = STRAND_COLORS[visualColorIndex(boardState, c) % STRAND_COLORS.length];
      return `<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="${(cell * 0.44).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }).join('');
    const walls = [];
    for (let i = 0; i < boardState.walls.length; i++) {
      if (!boardState.walls[i]) continue;
      const x = pad + (i % boardState.w) * cell + 2;
      const y = pad + Math.floor(i / boardState.w) * cell + 2;
      walls.push(`<rect x="${x}" y="${y}" width="${cell - 4}" height="${cell - 4}" rx="2.5" fill="rgba(255,255,255,0.12)"/>`);
    }
    return `<svg class="win-preview" viewBox="0 0 ${w} ${h}" aria-hidden="true">${walls.join('')}${paths}</svg>`;
  }

  function win() {
    won = true;
    dragging = false;
    endStroke(state);
    elapsed = startedAt ? performance.now() - startedAt : 0;
    audio.win();
    haptic('success');
    renderer.spawnParticles(state);

    const profileBefore = store.playerProfile();
    const chaptersBefore = store.achievementSummary().completedChapters;
    const stars = starsFor(state.moves);
    const def = mode === 'mirror' ? MIRROR_LEVELS[mirrorLevelIndex] : LEVELS[levelIndex];
    let newBest = false;
    if (mode === 'campaign' && def) {
      const res = store.recordLevel(def.id, { time: elapsed, moves: state.moves, stars, par: par(), difficulty: level.difficulty, chapter: def.chapter });
      newBest = res.newBest;
    } else if (mode === 'mirror' && def) {
      const res = store.recordMirror(def.id, { time: elapsed, moves: state.moves, stars });
      newBest = res.newBest;
    } else if (mode === 'daily') {
      const key = dailyKey();
      const prev = store.dailyResult(key);
      const better = !prev || prev.time == null || elapsed < prev.time;
      store.recordDaily(key, { done: true, time: elapsed, moves: state.moves });
      newBest = better;
    }

    let bestTime = elapsed;
    if (mode === 'campaign' && def) {
      bestTime = store.levelResult(def.id)?.bestTime ?? elapsed;
    } else if (mode === 'mirror' && def) {
      bestTime = store.mirrorResult(def.id)?.bestTime ?? elapsed;
    } else if (mode === 'bonus') {
      const result = store.recordBonus({ time: elapsed, moves: state.moves, stars });
      newBest = result.newBest;
      bestTime = result.record.bestTime ?? elapsed;
    }
    const profileAfter = store.playerProfile();
    const chaptersAfter = store.achievementSummary().completedChapters;
    const newGalleryChapter = chaptersAfter.find((ch) => !chaptersBefore.includes(ch));
    const newGalleryTile = newGalleryChapter ? GALLERY_TILES.find((tile) => tile.chapter === newGalleryChapter) : null;
    const xpEarned = Math.max(0, profileAfter.xp - profileBefore.xp);
    const leveledUp = profileAfter.level > profileBefore.level;
    const newlyUnlocked = profileAfter.rewards.filter((reward) => reward.unlocked && !profileBefore.unlockedRewards.includes(reward.id));
    const unlockedText = newlyUnlocked.map((reward) => i18n.lang === 'fa' ? reward.fa : reward.en).join('، ');
    const previewSvg = buildSolvedPreviewSvg(state);
    const shamsaPreviewSvg = buildVictoryShamsaSvg(state, STRAND_COLORS);
    const shareTitle = def ? t(`level.${def.id}.name`, def.name) : t('app.title');
    const shareText = i18n.lang === 'fa'
      ? `گره — ${shareTitle}\n${'★'.repeat(stars)}${'☆'.repeat(3 - stars)} · ${i18n.num(state.moves)} حرکت · ${formatTime(elapsed)}`
      : `Gereh — ${shareTitle}\n${'★'.repeat(stars)}${'☆'.repeat(3 - stars)} · ${state.moves} moves · ${formatTime(elapsed)}`;

    setTimeout(() => {
      const isLast = mode === 'campaign' && levelIndex >= LEVELS.length - 1;
      const isLastMirror = mode === 'mirror' && mirrorLevelIndex >= MIRROR_LEVELS.length - 1;
      const isBonus = mode === 'bonus';
      const starMarkup = [0, 1, 2]
        .map((k) => `<span class="win-star${k < stars ? ' is-lit' : ''}" style="--i:${k}">${k < stars ? '★' : '☆'}</span>`)
        .join('');
      openModal(`
        <h3>${t(isBonus ? 'bonus.winTitle' : 'win.title')}</h3>
        <p>${t(isBonus ? 'bonus.winSub' : 'win.sub')}</p>
        <div class="win-preview-wrap">
          <div id="win-preview-slot">${shamsaPreviewSvg}</div>
          <div class="win-preview-controls">
            <div class="segmented shamsa__seg" id="win-preview-toggle">
              <button type="button" data-preview="shamsa" class="is-active">${t('win.viewShamsa')}</button>
              <button type="button" data-preview="grid">${t('win.viewGrid')}</button>
            </div>
            <button type="button" class="win-preview-save" id="win-save-art">⬇ ${t('win.saveArt')}</button>
          </div>
        </div>
        <div class="win-stars">${starMarkup}</div>
        <div class="win-grid">
          <div><b>${formatTime(elapsed)}</b><span>${t('win.time')}</span></div>
          <div><b>${i18n.num(state.moves)}</b><span>${t('win.moves')}</span></div>
          <div><b>${formatTime(bestTime)}</b><span>${t('win.best')}</span></div>
        </div>
        ${newBest ? `<p style="color:var(--gold)">${t('win.newbest')}</p>` : ''}
        ${xpEarned ? `<p class="win-xp">+${i18n.num(xpEarned)} ${t('win.xpEarned')}</p>` : ''}
        ${leveledUp ? `<p class="win-levelup">${t('win.levelUp', { level: i18n.num(profileAfter.level) })}</p>` : ''}
        ${newGalleryTile ? `<p class="win-unlock">${t('win.galleryUnlocked')}: ${i18n.lang === 'fa' ? newGalleryTile.titleFa : newGalleryTile.titleEn}</p>` : ''}
        ${newlyUnlocked.length ? `<p class="win-unlock">${t('win.rewardUnlocked')}: ${unlockedText}</p>` : ''}
        ${isLastMirror ? `<p class="win-unlock">${t('mirror.win.last')}</p>` : ''}
        <div class="modal__actions">
          <button class="btn" data-act="share">${t('win.share')}</button>
          <button class="btn" data-act="${isBonus ? 'profile' : 'levels'}">${t(isBonus ? 'bonus.backProfile' : 'win.levels')}</button>
          <button class="btn" data-act="retry">${t('win.retry')}</button>
          ${
            isLast || isLastMirror || isBonus || mode === 'daily'
              ? ''
              : `<button class="btn btn--primary" data-act="next">${t('win.next')}</button>`
          }
        </div>
      `);
      const previewSlot = modalBody.querySelector('#win-preview-slot');
      const toggleBtns = modalBody.querySelectorAll('#win-preview-toggle button');
      toggleBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          toggleBtns.forEach((b) => b.classList.remove('is-active'));
          btn.classList.add('is-active');
          if (previewSlot) {
            previewSlot.innerHTML = btn.dataset.preview === 'grid' ? previewSvg : shamsaPreviewSvg;
          }
          audio.tap();
        });
      });
      const saveArtBtn = modalBody.querySelector('#win-save-art');
      if (saveArtBtn) {
        saveArtBtn.addEventListener('click', () => {
          const slug = (def?.id || 'puzzle').replace(/[^a-z0-9-]/gi, '');
          downloadSvgAsPng(shamsaPreviewSvg, `gereh-shamsa-${slug}.png`);
          toastMessage('shamsa.saved');
        });
      }
      const shareBtn = modalBody.querySelector('[data-act="share"]');
      if (shareBtn) {
        shareBtn.addEventListener('click', async () => {
          try {
            if (navigator.share) {
              await navigator.share({ title: t('app.title'), text: shareText });
              return;
            }
          } catch {
            // user dismissed share sheet
          }
          try {
            await navigator.clipboard.writeText(shareText);
            toastMessage('win.shared');
          } catch {
            toastMessage('win.shared');
          }
        });
      }
      const levelsAction = modalBody.querySelector('[data-act="levels"]');
      if (levelsAction) {
        levelsAction.addEventListener('click', () => {
          closeModal();
          if (mode === 'mirror') {
            renderMirrorLevels(currentMirrorVariant);
            showScreen('mirror');
          } else {
            renderLevels();
            showScreen('levels');
          }
        });
      }
      const profileAction = modalBody.querySelector('[data-act="profile"]');
      if (profileAction) {
        profileAction.addEventListener('click', () => {
          closeModal();
          renderMenu();
          showScreen('menu');
          openProfile();
        });
      }
      modalBody.querySelector('[data-act="retry"]').addEventListener('click', () => {
        closeModal();
        restart();
      });
      const nextBtn = modalBody.querySelector('[data-act="next"]');
      if (nextBtn) {
        nextBtn.addEventListener('click', () => {
          closeModal();
          if (mode === 'daily') {
            showScreen('menu');
            renderMenu();
          } else if (mode === 'mirror') {
            startMirrorLevel(mirrorLevelIndex + 1);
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
    symmetryViolations = [];
    elapsed = 0;
    startedAt = 0;
    updateHud();
  }

  /* ── tools ───────────────────────────────────────── */
  function doUndo() {
    if (!state) return;
    if (undo(state)) {
      symmetryViolations = [];
      audio.undo();
      updateHud();
    }
  }

  function doRedo() {
    if (!state) return;
    if (redo(state)) {
      symmetryViolations = [];
      audio.place(3);
      updateHud();
    }
  }

  function doReset() {
    if (!state) return;
    resetStrands(state);
    hint = null;
    symmetryViolations = [];
    startedAt = 0;
    elapsed = 0;
    won = false;
    audio.undo();
    updateHud();
  }

  function doHint() {
    if (!state || !level) return;
    const adaptive = store.adaptiveProfile();
    const policy = getDailyDifficultyProfile(adaptive.tier);
    const best = resolveHint(state, level.solution, policy.hintCount);
    if (!best) {
      toastMessage('toast.full');
      return;
    }
    hint = { cells: best.cells, kind: best.kind, until: performance.now() + policy.hintDurationMs };
    toastMessage(best.kind === 'conflict' ? 'toast.hintConflict' : 'toast.hint');
  }

  function updateKnowledgeButton() {
    const button = el('btn-knowledge-assist');
    if (button) button.disabled = mode !== 'campaign' || !level || level.chapter < 1 || level.chapter > CHAPTERS.length || knowledgeHintUsed;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char]);
  }

  function openKnowledgeCategories() {
    if (!state || !level || mode !== 'campaign' || level.chapter < 1 || level.chapter > CHAPTERS.length) {
      toastMessage('toast.knowledgeUnavailable');
      return;
    }
    if (knowledgeHintUsed) {
      toastMessage('knowledge.used');
      return;
    }
    const possible = resolveHint(state, level.solution, level.w * level.h);
    if (!possible || possible.kind !== 'next') {
      toastMessage(possible?.kind === 'conflict' ? 'knowledge.blocked' : 'toast.full');
      return;
    }

    const seen = store.knowledgeQuizSeenIds();
    const categories = KNOWLEDGE_DATA.categories.map((category) => {
      const progress = getKnowledgeCategoryProgress(category.id, seen);
      const title = i18n.lang === 'fa' ? category.titleFa : category.titleEn;
      return `
        <button class="knowledge-category" type="button" data-knowledge-category="${category.id}" ${progress.complete ? 'disabled' : ''}>
          <span>
            <span class="knowledge-category__title">${escapeHtml(title)}</span>
            <span class="knowledge-category__meta">${progress.complete ? t('knowledge.complete') : t('knowledge.progress', { used: i18n.num(progress.used), total: i18n.num(progress.total) })}</span>
          </span>
          <span class="knowledge-category__count">${i18n.num(progress.used)}/${i18n.num(progress.total)}</span>
        </button>`;
    }).join('');

    openModal(`
      <div class="knowledge-intro">
        <h3>${t('knowledge.title')}</h3>
        <p>${t('knowledge.subtitle')}</p>
      </div>
      <h4>${t('knowledge.categories')}</h4>
      <div class="knowledge-category-list">${categories}</div>
    `);
    modalBody.querySelectorAll('[data-knowledge-category]').forEach((button) => {
      button.addEventListener('click', () => startKnowledgeQuestion(button.dataset.knowledgeCategory));
    });
  }

  function startKnowledgeQuestion(categoryId) {
    if (timerId) clearInterval(timerId);
    timerId = null;
    const question = pickKnowledgeQuestion(categoryId, store.knowledgeQuizSeenIds());
    if (!question) {
      openKnowledgeCategories();
      return;
    }
    if (!store.markKnowledgeQuestionSeen(question.id)) {
      startKnowledgeQuestion(categoryId);
      return;
    }
    activeKnowledgeQuestion = question;
    activeKnowledgeCategory = categoryId;
    const options = question.options.map((option, index) => `
      <button class="knowledge-option" type="button" data-knowledge-answer="${index}">${escapeHtml(option)}</button>
    `).join('');
    openModal(`
      <div class="knowledge-timer">
        <div class="knowledge-timer__row"><span>${t('knowledge.timer')}</span><strong id="knowledge-timer">۳۰</strong></div>
        <div class="knowledge-timer__track"><div class="knowledge-timer__fill" id="knowledge-timer-fill"></div></div>
      </div>
      <small>${t('knowledge.question')}</small>
      <h3 class="knowledge-question">${escapeHtml(question.question)}</h3>
      <div class="knowledge-options">${options}</div>
    `);
    modalBody.querySelectorAll('[data-knowledge-answer]').forEach((button) => {
      button.addEventListener('click', () => finishKnowledgeAnswer(Number(button.dataset.knowledgeAnswer), false));
    });
    knowledgeDeadline = Date.now() + 30_000;
    updateKnowledgeTimer();
    timerId = setInterval(updateKnowledgeTimer, 200);
  }

  function updateKnowledgeTimer() {
    if (!activeKnowledgeQuestion || !knowledgeDeadline) return;
    const remaining = Math.max(0, knowledgeDeadline - Date.now());
    const seconds = Math.ceil(remaining / 1000);
    const timer = modalBody.querySelector('#knowledge-timer');
    const fill = modalBody.querySelector('#knowledge-timer-fill');
    if (timer) timer.textContent = i18n.num(seconds);
    if (fill) fill.style.width = (remaining / 30_000 * 100) + '%';
    if (remaining <= 0) finishKnowledgeAnswer(null, true);
  }

  function applyKnowledgeAssist() {
    if (!state || !level) return 0;
    endStroke(state);
    const target = level.chapter >= 6 ? 2 : 1;
    let applied = 0;
    for (let i = 0; i < target; i++) {
      const suggestion = resolveHint(state, level.solution, level.w * level.h);
      if (!suggestion || suggestion.kind !== 'next') break;
      if (!applyStrandCompletion(state, suggestion.color, suggestion.cells)) break;
      applied++;
      audio.place(suggestion.color);
      haptic('success');
      afterMove();
      if (won) break;
    }
    return applied;
  }

  function showKnowledgeFeedback(categoryId, question, status, blocked = false) {
    activeKnowledgeQuestion = null;
    const title = blocked
      ? t('knowledge.blocked')
      : status === 'timeout' ? t('knowledge.timeout') : status === 'correct' ? t('knowledge.correct') : t('knowledge.incorrect');
    const correct = question.options[question.correctIndex];
    openModal(`
      <div class="knowledge-feedback">
        <span class="knowledge-feedback__mark" aria-hidden="true">${status === 'correct' && !blocked ? '✦' : '✓'}</span>
        <h3>${title}</h3>
        <p class="knowledge-feedback__answer">${t('knowledge.answer')} <b>${escapeHtml(correct)}</b></p>
        <div class="modal__actions">
          <button class="btn btn--primary" type="button" data-knowledge-next>${t('knowledge.next')}</button>
          <button class="btn btn--ghost" type="button" data-knowledge-categories>${t('knowledge.categoriesBack')}</button>
        </div>
      </div>
    `);
    modalBody.querySelector('[data-knowledge-next]').addEventListener('click', () => startKnowledgeQuestion(categoryId));
    modalBody.querySelector('[data-knowledge-categories]').addEventListener('click', openKnowledgeCategories);
  }

  function finishKnowledgeAnswer(answerIndex, timedOut) {
    const question = activeKnowledgeQuestion;
    const categoryId = activeKnowledgeCategory;
    if (!question || !categoryId) return;
    if (timerId) clearInterval(timerId);
    timerId = null;
    knowledgeDeadline = 0;
    const correct = !timedOut && answerIndex === question.correctIndex;
    if (correct) {
      const applied = applyKnowledgeAssist();
      if (applied > 0) {
        knowledgeHintUsed = true;
        updateKnowledgeButton();
        closeModal();
        toastMessage('toast.knowledgeSuccess', { count: i18n.num(applied) });
        return;
      }
      showKnowledgeFeedback(categoryId, question, 'correct', true);
      return;
    }
    showKnowledgeFeedback(categoryId, question, timedOut ? 'timeout' : 'incorrect');
  }

  /* ── daily & sandbox ─────────────────────────────── */
  function dailyKey() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function dailyDef() {
    const key = dailyKey();
    const savedTier = store.dailyResult(key)?.adaptiveTier;
    const currentTier = savedTier || store.adaptiveProfile().tier;
    const candidates = savedTier ? [savedTier] : [...new Set([currentTier, 'balanced', 'supportive'])];
    let generated = null;
    let selected = 'balanced';

    for (const tier of candidates) {
      const profile = getDailyDifficultyProfile(tier);
      generated = generateLevel({
        w: profile.w,
        h: profile.h,
        colors: profile.colors,
        wallPattern: profile.wallPattern,
        seed: hashString(key + ':' + tier),
        budgetMs: tier === 'challenging' ? 1400 : 1000,
      });
      if (generated) {
        selected = tier;
        break;
      }
    }
    if (!generated) return null;
    store.setDailyAdaptiveTier(key, selected);
    const profile = getDailyDifficultyProfile(selected);
    return {
      id: 'daily-' + key,
      chapter: 0,
      name: { fa: 'روزنگارِ ' + key, en: 'Daily ' + key },
      colors: profile.colors,
      difficulty: profile.difficulty,
      adaptiveTier: selected,
      ...generated,
    };
  }

  function startDaily() {
    const def = dailyDef();
    if (!def) {
      toastMessage('toast.start');
      return;
    }
    startLevel(-1, 'daily', def);
  }

  function startBonus() {
    const launched = launchBonusGame({
      xp: store.playerProfile().xp,
      closeModal,
      startLevel,
      createBonusLevel,
    });
    if (!launched) toastMessage('toast.bonusLocked');
  }

  function startSandbox() {
    const baseSeed = (Date.now() ^ 0x5f3a) >>> 0;
    const deadline = Date.now() + 800;
    let def = null;
    for (let attempt = 0; attempt < 3 && !def; attempt++) {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) break;
      def = generateLevel({
        w: 7,
        h: 7,
        colors: 5,
        wallPattern: 'scatter',
        seed: (baseSeed + Math.imul(attempt, 0x9e3779b9)) >>> 0,
        budgetMs: remainingMs,
      });
    }
    if (!def) {
      toastMessage('toast.generatorFailed');
      return;
    }
    startLevel(-1, 'sandbox', {
      id: 'sandbox',
      chapter: 0,
      name: { fa: 'میزِ کار', en: 'Workbench' },
      colors: 5,
      difficulty: 1,
      ...def,
    });
  }

  function openProfile() {
    const profile = store.playerProfile();
    const adaptive = store.adaptiveProfile();
    const cosmetics = store.getCosmetics();
    const rank = i18n.lang === 'fa' ? profile.rankFa : profile.rankEn;
    const avatar = AVATAR_GLYPHS[cosmetics.avatar] || AVATAR_GLYPHS.default;
    const badge = profile.rewards.find((reward) => reward.id === cosmetics.badge);
    const badgeLabel = badge ? (i18n.lang === 'fa' ? badge.fa : badge.en) : t('profile.noBadge');

    const rewards = profile.rewards.map((reward) => {
      const title = i18n.lang === 'fa' ? reward.fa : reward.en;
      const slot = reward.type === 'bonus' ? null : reward.type;
      const equipped = slot && cosmetics[slot] === reward.id;
      const bonusRecord = reward.type === 'bonus' ? store.bonusResult() : null;
      const status = reward.type === 'bonus'
        ? (bonusRecord.done ? t('bonus.completed') : reward.unlocked ? t('bonus.ready') : t('profile.lockedAt', { xp: i18n.num(reward.xp) }))
        : (reward.unlocked ? t('profile.unlocked') : t('profile.lockedAt', { xp: i18n.num(reward.xp) }));
      let action = '';
      if (reward.type === 'bonus') {
        action = reward.unlocked
          ? '<button class="btn btn--ghost cosmetic-equip" type="button" data-play-bonus>' + t(bonusRecord.done ? 'bonus.playAgain' : 'bonus.play') + '</button>'
          : '<span class="cosmetic-state">' + t('profile.locked') + '</span>';
      } else if (!reward.unlocked) {
        action = '<span class="cosmetic-state">' + t('profile.locked') + '</span>';
      } else if (equipped) {
        action = '<span class="cosmetic-state is-equipped">✓ ' + t('profile.equipped') + '</span>';
      } else {
        action = '<button class="btn btn--ghost cosmetic-equip" type="button" data-equip="' + reward.id + '">' + t('profile.equip') + '</button>';
      }
      return '<div class="achievement-row ' + (reward.unlocked ? 'is-unlocked' : 'is-locked') + '">' +
        '<span class="achievement-row__icon">' + (reward.unlocked ? '✦' : '◇') + '</span>' +
        '<span class="achievement-row__body"><b>' + title + '</b><small>' + status + '</small></span>' +
        action +
      '</div>';
    }).join('');

    const clearActions = [
      cosmetics.ornament ? '<button class="btn btn--ghost cosmetic-clear" type="button" data-clear-cosmetic="ornament">' + t('profile.removeOrnament') + '</button>' : '',
      cosmetics.badge ? '<button class="btn btn--ghost cosmetic-clear" type="button" data-clear-cosmetic="badge">' + t('profile.removeBadge') + '</button>' : '',
    ].join('');

    openModal(
      '<h3>' + t('profile.title') + '</h3>' +
      '<div class="profile-card">' +
        '<div class="profile-card__identity"><span class="profile-avatar profile-avatar--' + cosmetics.avatar + '">' + avatar + '</span><div>' +
          '<div class="profile-card__top"><strong>' + t('profile.level', { level: i18n.num(profile.level) }) + '</strong><span>' + rank + '</span></div>' +
          '<small class="profile-badge">' + badgeLabel + '</small>' +
        '</div></div>' +
        '<div class="profile-card__xp"><b>' + t('menu.xp', { xp: i18n.num(profile.xp) }) + '</b><span>' + t('profile.nextLevel', { xp: i18n.num(profile.nextLevelXp - profile.currentLevelXp) }) + '</span></div>' +
        '<div class="profile-progress"><span style="width:' + profile.progressPercent + '%"></span></div>' +
        '<div class="profile-card__stats"><span>' + t('profile.completed', { count: i18n.num(profile.completedLevels) }) + '</span><span>' + t('profile.stars', { count: i18n.num(profile.stars) }) + '</span></div>' +
      '</div>' +
      '<div class="adaptive-card">' +
        '<div class="adaptive-card__heading"><strong>' + t('adaptive.title') + '</strong><span>' + t('adaptive.tier.' + adaptive.tier) + '</span></div>' +
        '<div class="adaptive-card__detail">' +
          (adaptive.samples >= adaptive.requiredSamples
            ? t('adaptive.basedOn', { count: i18n.num(adaptive.samples) })
            : t('adaptive.collecting', { count: i18n.num(adaptive.samples), required: i18n.num(adaptive.requiredSamples) })) +
        '</div>' +
        (adaptive.score === null ? '' : '<div class="adaptive-progress"><span style="width:' + adaptive.score + '%"></span></div>') +
        '<small>' + t('adaptive.explainer') + '</small>' +
      '</div>' +
      '<h3 class="profile-section-title">' + t('profile.rewards') + '</h3>' +
      '<div class="achievement-list">' + rewards + '</div>' +
      '<div class="modal__actions">' + clearActions + '<button class="btn btn--primary" data-close>' + t('settings.close') + '</button></div>'
    );

    modalBody.querySelectorAll('[data-play-bonus]').forEach((button) => {
      button.addEventListener('click', startBonus);
    });
    modalBody.querySelectorAll('[data-equip]').forEach((button) => {
      button.addEventListener('click', () => {
        if (!store.equipReward(button.dataset.equip)) return;
        applyTheme();
        renderMenu();
        openProfile();
      });
    });
    modalBody.querySelectorAll('[data-clear-cosmetic]').forEach((button) => {
      button.addEventListener('click', () => {
        if (!store.clearCosmetic(button.dataset.clearCosmetic)) return;
        renderMenu();
        openProfile();
      });
    });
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
        <strong>${t('menu.xp', { xp: i18n.num(summary.xp) })}</strong>
        <span>${t('achievements.progress', { done: i18n.num(summary.unlocked.length), total: i18n.num(summary.achievements.length) })}</span>
      </div>
      <div class="achievement-list">${rows}</div>
      <div class="modal__actions"><button class="btn btn--primary" data-close>${t('settings.close')}</button></div>`);
  }

  function openGallery() {
    const completed = store.achievementSummary().completedChapters;
    const cards = GALLERY_TILES.map((tile) => {
      const unlocked = completed.includes(tile.chapter);
      const city = i18n.lang === 'fa' ? tile.cityFa : tile.cityEn;
      const title = i18n.lang === 'fa' ? tile.titleFa : tile.titleEn;
      const note = unlocked
        ? (i18n.lang === 'fa' ? tile.noteFa : tile.noteEn)
        : t('gallery.locked', { chapter: i18n.num(tile.chapter) });
      return `<div class="gallery-card${unlocked ? ' is-unlocked' : ' is-locked'}">
        <div class="gallery-card__art">${medallionSvg(tile, !unlocked)}</div>
        <div class="gallery-card__meta">
          <span class="gallery-card__city">${city}</span>
          <strong>${title}</strong>
          <small>${note}</small>
        </div>
      </div>`;
    }).join('');
    openModal(`<h3>${t('gallery.title')}</h3>
      <p class="gallery-progress">${t('gallery.progress', { done: i18n.num(completed.length), total: i18n.num(GALLERY_TILES.length) })}</p>
      <div class="gallery-grid">${cards}</div>
      <div class="modal__actions"><button class="btn btn--primary" data-close>${t('settings.close')}</button></div>`);
  }

  /* ── shamsa studio ───────────────────────────────── */
  function showShamsaToast(key) {
    if (!shamsaToastEl) return;
    shamsaToastEl.textContent = t(key);
    shamsaToastEl.hidden = false;
    shamsaToastEl.style.animation = 'none';
    void shamsaToastEl.offsetWidth;
    shamsaToastEl.style.animation = '';
    clearTimeout(showShamsaToast._timer);
    showShamsaToast._timer = setTimeout(() => {
      shamsaToastEl.hidden = true;
    }, 1700);
  }

  function triggerDataUrlDownload(dataUrl, filename) {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function downloadSvgAsPng(svgMarkup, filename) {
    const img = new Image();
    const encoded = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup);
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 1024;
      c.height = 1024;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, 1024, 1024);
      triggerDataUrlDownload(c.toDataURL('image/png'), filename);
    };
    img.src = encoded;
  }

  function renderShamsaSwatches() {
    const palWrap = el('shamsa-palettes');
    const colWrap = el('shamsa-swatches');
    if (!palWrap || !colWrap) return;
    palWrap.innerHTML = SHAMSA_PALETTES.map((pal, idx) =>
      `<button type="button" class="shamsa-pal-btn${idx === activeShamsaPalette ? ' is-active' : ''}" data-pal="${idx}" title="${escapeHtml(i18n.lang === 'fa' ? pal.nameFa : pal.nameEn)}" style="background:linear-gradient(135deg,${pal.bg1},${pal.colors[0]})"></button>`
    ).join('');
    const currentPal = SHAMSA_PALETTES[activeShamsaPalette] || SHAMSA_PALETTES[0];
    colWrap.innerHTML = currentPal.colors.map((hex, idx) =>
      `<button type="button" class="shamsa-color-btn${idx === activeShamsaColor ? ' is-active' : ''}" data-col="${idx}" style="background:${hex};--sw:${hex}" aria-label="${hex}"></button>`
    ).join('');
    palWrap.querySelectorAll('[data-pal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeShamsaPalette = Number(btn.dataset.pal);
        activeShamsaColor = 0;
        shamsaStudio?.setPalette(activeShamsaPalette);
        renderShamsaSwatches();
        audio.tap();
      });
    });
    colWrap.querySelectorAll('[data-col]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeShamsaColor = Number(btn.dataset.col);
        shamsaStudio?.setColor(activeShamsaColor);
        colWrap.querySelectorAll('[data-col]').forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        audio.tap();
      });
    });
  }

  function renderShamsaFolds() {
    const wrap = el('shamsa-folds');
    if (!wrap) return;
    const current = shamsaStudio?.folds ?? 8;
    wrap.innerHTML = SHAMSA_FOLDS.map((f) =>
      `<button type="button" data-fold="${f}" class="${f === current ? 'is-active' : ''}">${i18n.num(f)}</button>`
    ).join('');
    wrap.querySelectorAll('[data-fold]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = Number(btn.dataset.fold);
        shamsaStudio?.setFolds(next);
        wrap.querySelectorAll('[data-fold]').forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        audio.tap();
      });
    });
  }

  function openShamsaStudio() {
    if (!shamsaCanvas) return;
    if (!shamsaStudio) {
      shamsaStudio = createShamsaStudio(shamsaCanvas, {
        onWeaveNote: (rNorm) => {
          audio.resume();
          audio.weave(rNorm);
        },
        onChange: () => {
          const undoBtn = el('shamsa-undo');
          if (undoBtn) undoBtn.disabled = !shamsaStudio.hasStrokes;
        },
      });
    }
    if (!shamsaInitialized) {
      shamsaInitialized = true;
      el('shamsa-brushes')?.querySelectorAll('[data-brush]').forEach((btn) => {
        btn.addEventListener('click', () => {
          shamsaStudio.setBrush(btn.dataset.brush);
          el('shamsa-brushes').querySelectorAll('[data-brush]').forEach((b) => b.classList.remove('is-active'));
          btn.classList.add('is-active');
          audio.tap();
        });
      });
      el('shamsa-inspire')?.addEventListener('click', () => {
        audio.resume();
        shamsaStudio.inspire();
      });
      el('shamsa-spin')?.addEventListener('click', (e) => {
        const on = shamsaStudio.toggleSpin();
        e.currentTarget.classList.toggle('is-active', on);
        audio.tap();
      });
      el('shamsa-guide')?.addEventListener('click', (e) => {
        const on = shamsaStudio.toggleGuide();
        e.currentTarget.classList.toggle('is-active', on);
        audio.tap();
      });
      el('shamsa-undo')?.addEventListener('click', () => {
        if (shamsaStudio.undo()) audio.undo();
      });
      el('shamsa-clear')?.addEventListener('click', () => {
        shamsaStudio.clear();
        audio.undo();
      });
      el('shamsa-save')?.addEventListener('click', () => {
        if (!shamsaStudio.hasStrokes) {
          showShamsaToast('shamsa.empty');
          return;
        }
        triggerDataUrlDownload(shamsaStudio.exportPng(), `gereh-shamsa-${Date.now()}.png`);
        showShamsaToast('shamsa.saved');
        audio.close(1);
      });
      // Gift the player a breathtaking blooming rosette on very first visit!
      setTimeout(() => {
        if (document.querySelector('[data-screen="shamsa"]')?.classList.contains('is-active') && !shamsaStudio.hasStrokes) {
          shamsaStudio.inspire();
        }
      }, 220);
    }
    renderShamsaSwatches();
    renderShamsaFolds();
    const undoBtn = el('shamsa-undo');
    if (undoBtn) undoBtn.disabled = !shamsaStudio.hasStrokes;
    shamsaStudio.start();
  }

  /* ── interactive tutorial ────────────────────────── */
  function tutorialCellFromEvent(event) {
    if (!tutorialCanvas || !tutorialRenderer) return -1;
    const rect = tutorialCanvas.getBoundingClientRect();
    return tutorialRenderer.cellAt(event.clientX - rect.left, event.clientY - rect.top);
  }

  function resizeTutorialBoard() {
    if (tutorialRenderer && tutorialLevel) tutorialRenderer.resize(tutorialLevel);
  }

  function stopTutorialLoop() {
    if (tutorialRaf) cancelAnimationFrame(tutorialRaf);
    tutorialRaf = null;
  }

  function startTutorialLoop() {
    if (!tutorialRenderer || !tutorialState || tutorialRaf) return;
    resizeTutorialBoard();
    tutorialLastFrame = performance.now();
    const frame = (now) => {
      const dt = Math.min(0.05, (now - tutorialLastFrame) / 1000);
      tutorialLastFrame = now;
      if (tutorialState && tutorialRenderer) {
        const step = getTutorialStep(tutorialStepIndex);
        const guideHint = step && !tutorialComplete && step.hintCells
          ? (step.id === 'retrace' && !tutorialTracker.retracted && !tutorialTracker.undone
            ? { cells: [2, 1], kind: 'conflict' }
            : { cells: step.hintCells, kind: 'next' })
          : null;
        tutorialRenderer.draw(tutorialState, activeRendererTheme(), {
          time: now,
          dt,
          hint: guideHint,
          ornament: null,
          symbols: store.getSetting('symbols', true),
          colorblind: store.getSetting('colorblind', false),
        });
      }
      tutorialRaf = requestAnimationFrame(frame);
    };
    tutorialRaf = requestAnimationFrame(frame);
  }

  function updateTutorialUi() {
    const step = getTutorialStep(tutorialStepIndex);
    if (!step || !tutorialState) return;
    const evalRes = evaluateTutorialStep(step, tutorialState, tutorialTracker);
    tutorialComplete = evalRes.complete;

    const label = el('tutorial-step-label');
    if (label) {
      label.textContent = t('tutorial.stepLabel', {
        step: i18n.num(tutorialStepIndex + 1),
        total: i18n.num(TUTORIAL_STEPS.length),
      });
    }
    const titleEl = el('tutorial-step-title');
    if (titleEl) titleEl.textContent = t(step.titleKey);
    const bodyEl = el('tutorial-step-body');
    if (bodyEl) bodyEl.textContent = t(step.bodyKey);

    const feedbackEl = el('tutorial-feedback');
    if (feedbackEl) {
      const key = evalRes.feedbackKey || step.promptKey;
      feedbackEl.textContent = t(key);
      feedbackEl.classList.toggle('is-done', evalRes.complete);
      feedbackEl.classList.toggle('is-warn', key === 'tutorial.step2.emptyWarning');
    }

    const dots = el('tutorial-steps')?.querySelectorAll('.tutorial__dot') || [];
    dots.forEach((dot, idx) => {
      dot.classList.toggle('is-active', idx === tutorialStepIndex);
      dot.classList.toggle('is-done', idx < tutorialStepIndex || (idx === tutorialStepIndex && evalRes.complete));
    });

    const undoBtn = el('tutorial-undo');
    if (undoBtn) undoBtn.disabled = tutorialState.history.length === 0;

    const nextBtn = el('tutorial-next');
    if (nextBtn) {
      const isLast = tutorialStepIndex >= TUTORIAL_STEPS.length - 1;
      nextBtn.textContent = t(isLast ? 'tutorial.finish' : 'tutorial.next');
      nextBtn.disabled = !evalRes.complete;
    }
  }

  function loadTutorialStep(index) {
    const step = getTutorialStep(index);
    if (!step) return;
    tutorialStepIndex = index;
    tutorialLevel = createTutorialLevel(step);
    tutorialState = createState(tutorialLevel);
    applyTutorialInitialState(tutorialState, step);
    tutorialTracker = { retracted: false, undone: false };
    tutorialComplete = false;
    tutorialDragging = false;
    tutorialLastCell = -1;
    updateTutorialUi();
    resizeTutorialBoard();
  }

  function initTutorialBindings() {
    if (tutorialInitialized || !tutorialCanvas) return;
    tutorialInitialized = true;

    tutorialCanvas.addEventListener('pointerdown', (event) => {
      if (!tutorialState || tutorialComplete) return;
      audio.resume();
      tutorialCanvas.setPointerCapture(event.pointerId);
      const cell = tutorialCellFromEvent(event);
      const res = pressCell(tutorialState, cell);
      if (!res.ok) {
        audio.error();
        tutorialRenderer?.bump(0.5);
        return;
      }
      tutorialDragging = true;
      tutorialLastCell = cell;
    });

    tutorialCanvas.addEventListener('pointermove', (event) => {
      if (!tutorialDragging || !tutorialState || !tutorialState.pending) return;
      const samples = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [];
      const points = samples.length ? [...samples, event] : [event];
      for (const sample of points) {
        const target = tutorialCellFromEvent(sample);
        if (target < 0 || tutorialLastCell < 0) continue;
        const path = interpolateCellPath(tutorialLastCell, target, tutorialState.w);
        for (const cell of path) {
          if (!tutorialState.pending) break;
          const color = tutorialState.pending.color;
          reopenStroke(tutorialState, cell);
          const res = dragTo(tutorialState, cell);
          if (!res.ok) {
            if (res.reason === 'wall') tutorialLastCell = cell;
            break;
          }
          tutorialLastCell = cell;
          if (!res.noop) {
            if (res.retrace) {
              tutorialTracker.retracted = true;
              audio.undo();
            } else {
              audio.place(color);
            }
            if (isColorComplete(tutorialState, color)) {
              audio.close(0);
              tutorialRenderer?.spawnStrandBurst(tutorialState, color);
            }
            const beforeDone = tutorialComplete;
            updateTutorialUi();
            if (!beforeDone && tutorialComplete) {
              audio.win();
              tutorialRenderer?.spawnParticles(tutorialState);
            }
          }
        }
      }
    });

    const stopTutorialDrag = () => {
      if (!tutorialState) return;
      tutorialDragging = false;
      tutorialLastCell = -1;
      endStroke(tutorialState);
    };
    tutorialCanvas.addEventListener('pointerup', stopTutorialDrag);
    tutorialCanvas.addEventListener('pointercancel', stopTutorialDrag);
    tutorialCanvas.addEventListener('pointerleave', stopTutorialDrag);

    el('tutorial-undo')?.addEventListener('click', () => {
      if (!tutorialState) return;
      if (undo(tutorialState)) {
        tutorialTracker.undone = true;
        audio.undo();
        updateTutorialUi();
      }
    });

    el('tutorial-reset')?.addEventListener('click', () => {
      loadTutorialStep(tutorialStepIndex);
      audio.undo();
    });

    el('tutorial-skip')?.addEventListener('click', () => {
      store.setSetting('tutorialDone', true);
      renderMenu();
      showScreen('menu');
    });

    el('tutorial-next')?.addEventListener('click', () => {
      if (!tutorialComplete) return;
      if (tutorialStepIndex >= TUTORIAL_STEPS.length - 1) {
        store.setSetting('tutorialDone', true);
        audio.win();
        renderMenu();
        showScreen('menu');
      } else {
        loadTutorialStep(tutorialStepIndex + 1);
        audio.tap();
      }
    });
  }

  function startTutorial(index = 0) {
    if (!tutorialCanvas || !tutorialRenderer) return;
    initTutorialBindings();
    loadTutorialStep(index);
    showScreen('tutorial');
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
      <div class="modal__actions">
        <button class="btn" type="button" data-act="replay-tutorial">${t('settings.tutorial')}</button>
        <button class="btn btn--primary" data-close>${t('settings.close')}</button>
      </div>
    `);
    modalBody.querySelector('[data-act="replay-tutorial"]')?.addEventListener('click', () => {
      closeModal();
      startTutorial(0);
    });
  }

  async function updateApplication(button, status) {
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = t('about.updateChecking');
    try {
      const release = await fetchLatestAndroidRelease();
      const asset = findLatestAndroidAsset(release);
      if (compareVersions(VERSION, asset.version) >= 0) {
        status.textContent = t('about.updateCurrent');
        return;
      }
      status.textContent = t('about.updateFound', { version: asset.version });
      if (!isNative()) {
        window.location.assign(asset.url);
        return;
      }

      const permission = await GerehUpdater.canInstallPackages();
      if (!permission.allowed) {
        await GerehUpdater.openInstallSettings();
        status.textContent = t('about.updatePermission');
        return;
      }

      const { downloadId } = await GerehUpdater.downloadApk({
        url: asset.url,
        fileName: asset.name,
      });
      for (let attempt = 0; attempt < 600; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        const progress = await GerehUpdater.getDownloadStatus({ downloadId });
        if (progress.status === 'failed') {
          throw new Error(t('about.updateDownloadFailed', { reason: progress.reason ?? '' }));
        }
        if (progress.status === 'successful') {
          status.textContent = t('about.updateInstalling');
          const install = await GerehUpdater.installDownloaded({ downloadId });
          if (install.permissionRequired) {
            await GerehUpdater.openInstallSettings();
            status.textContent = t('about.updatePermission');
          }
          return;
        }
        status.textContent = t('about.updateProgress', { progress: progress.progress ?? 0 });
      }
      throw new Error(t('about.updateTimeout'));
    } catch (error) {
      status.textContent = error?.message || t('about.updateFailed');
    } finally {
      button.disabled = false;
    }
  }

  function openAbout() {
    openModal(`
      <div class="modal__about-mark" aria-hidden="true">✺</div>
      <h3>${t('about.title')}</h3>
      <p>${t('about.description')}</p>
      <div class="about-meta">
        <strong>${t('about.creator')}</strong>
        <span>مهدی توفیقی نعیم</span>
      </div>
      <div class="about-links">
        <a href="https://github.com/mehditofighi73" target="_blank" rel="noopener noreferrer">${t('about.github')}</a>
        <a href="https://github.com/mehditofighi73/gereh-android" target="_blank" rel="noopener noreferrer">${t('about.project')}</a>
      </div>
      <span class="modal__about-version">${t('about.version', { version: VERSION })}</span>
      <div class="about-update">
        <button class="btn btn--primary" id="about-update" type="button">${t('about.update')}</button>
        <p id="about-update-status" class="about-update__status" role="status" aria-live="polite"></p>
      </div>
      <div class="modal__actions"><button class="btn" data-close>${t('settings.close')}</button></div>
    `);
    const updateButton = el('about-update');
    const updateStatus = el('about-update-status');
    updateButton.addEventListener('click', () => updateApplication(updateButton, updateStatus));
  }

  function openSettings() {
    const lang = store.getSetting('lang', 'fa');
    const theme = store.getSetting('theme', 'dark');
    const sound = store.getSetting('sound', true);
    const soundStyle = store.getSetting('soundStyle', 'oud');
    const zen = store.getSetting('zen', false);
    const haptics = store.getSetting('haptics', true);
    const symbols = store.getSetting('symbols', true);
    const colorblind = store.getSetting('colorblind', false);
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
        <span>${t('settings.soundStyle')}</span>
        <div class="segmented" data-seg="soundStyle">
          <button data-val="oud" class="${soundStyle === 'oud' ? 'is-active' : ''}">${t('settings.soundOud')}</button>
          <button data-val="santur" class="${soundStyle === 'santur' ? 'is-active' : ''}">${t('settings.soundSantur')}</button>
          <button data-val="chime" class="${soundStyle === 'chime' ? 'is-active' : ''}">${t('settings.soundChime')}</button>
        </div>
      </div>
      <div class="settings-row">
        <span>${t('settings.zen')}</span>
        <div class="segmented" data-seg="zen">
          <button data-val="on" class="${zen ? 'is-active' : ''}">${t('settings.on')}</button>
          <button data-val="off" class="${zen ? '' : 'is-active'}">${t('settings.off')}</button>
        </div>
      </div>
      <div class="settings-row">
        <span>${t('settings.haptics')}</span>
        <div class="segmented" data-seg="haptics">
          <button data-val="on" class="${haptics ? 'is-active' : ''}">${t('settings.on')}</button>
          <button data-val="off" class="${haptics ? '' : 'is-active'}">${t('settings.off')}</button>
        </div>
      </div>
      <div class="settings-row">
        <span>${t('settings.symbols')}</span>
        <div class="segmented" data-seg="symbols">
          <button data-val="on" class="${symbols ? 'is-active' : ''}">${t('settings.on')}</button>
          <button data-val="off" class="${symbols ? '' : 'is-active'}">${t('settings.off')}</button>
        </div>
      </div>
      <div class="settings-row">
        <span>${t('settings.colorblind')}</span>
        <div class="segmented" data-seg="colorblind">
          <button data-val="on" class="${colorblind ? 'is-active' : ''}">${t('settings.on')}</button>
          <button data-val="off" class="${colorblind ? '' : 'is-active'}">${t('settings.off')}</button>
        </div>
      </div>
      <div class="settings-row">
        <span>${t('settings.tutorial')}</span>
        <button class="btn btn--ghost" data-act="replay-tutorial" style="flex:0;min-width:0;padding:8px 14px">${t('settings.tutorialReplay')}</button>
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
            refreshSettingsLanguage({
              value,
              setLang: (lang) => i18n.setLang(lang),
              renderMenu,
              renderLevels,
              currentChapter,
              level,
              updateGameName: (currentLevel) => {
                el('game-name').textContent = t(`level.${currentLevel.id}.name`, currentLevel.name);
                if (mode === 'mirror' && currentLevel.symmetry) {
                  gameBaseMeta = mirrorGameMeta(currentLevel, currentLevel);
                  el('game-meta').textContent = gameBaseMeta;
                }
                renderMirrorLevels(currentMirrorVariant);
              },
              reopenSettings: openSettings,
            });
          } else if (kind === 'theme') {
            store.setSetting('theme', value);
            applyTheme();
          } else if (kind === 'sound') {
            store.setSetting('sound', value === 'on');
            updateSoundIcon();
          } else if (kind === 'soundStyle') {
            store.setSetting('soundStyle', value);
            audio.resume();
            audio.close(0);
          } else if (kind === 'zen') {
            store.setSetting('zen', value === 'on');
            updateHud();
          } else if (kind === 'haptics') {
            store.setSetting('haptics', value === 'on');
          } else if (kind === 'symbols') {
            store.setSetting('symbols', value === 'on');
          } else if (kind === 'colorblind') {
            store.setSetting('colorblind', value === 'on');
            updateHud();
          }
        });
      });
    });

    modalBody.querySelector('[data-act="replay-tutorial"]')?.addEventListener('click', () => {
      closeModal();
      startTutorial(0);
    });

    modalBody.querySelector('[data-act="export-backup"]').addEventListener('click', async () => {
      try {
        await exportBackupFile(store.exportData(), {
          native: isNative(),
          shareFile: shareTextFile,
          download: downloadTextFile,
        });
        toastMessage('toast.backupExported');
      } catch (error) {
        // Dismissing the share sheet is not a failure.
        if (!isShareCancelled(error)) toastMessage('toast.backupFailed');
      }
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
        renderMirrorLevels(currentMirrorVariant);
        closeModal();
      };
    });
  }

  /* ── chrome ──────────────────────────────────────── */
  function applyTheme() {
    const theme = store.getSetting('theme', 'dark');
    const cosmetics = store.getCosmetics();
    const midnight = theme === 'dark' && cosmetics.theme === 'theme-midnight';
    const lapis = theme === 'dark' && cosmetics.theme === 'theme-lapis';
    const observatory = theme === 'dark' && cosmetics.theme === 'theme-observatory';
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.skin = midnight ? 'midnight' : lapis ? 'lapis' : observatory ? 'observatory' : 'default';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute(
        'content',
        midnight ? '#050914' : lapis ? '#08172b' : observatory ? '#10051f' : theme === 'dark' ? '#0b1120' : '#f3ead9'
      );
    }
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
    renderMirrorLevels(currentMirrorVariant);
    if (level) {
      el('game-name').textContent = t(`level.${level.id}.name`, level.name);
      if (mode === 'mirror' && level.symmetry) {
        gameBaseMeta = mirrorGameMeta(level, level);
        el('game-meta').textContent = gameBaseMeta;
      }
    }
    if (document.querySelector('[data-screen="tutorial"]')?.classList.contains('is-active')) {
      updateTutorialUi();
    }
    if (document.querySelector('[data-screen="shamsa"]')?.classList.contains('is-active')) {
      renderShamsaSwatches();
      renderShamsaFolds();
    }
    updateSoundIcon();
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
  el('btn-about').addEventListener('click', openAbout);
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
      renderMirrorLevels(currentMirrorVariant);
      toastMessage('toast.backupImported');
      closeModal();
    } catch {
      toastMessage('toast.backupInvalid');
    }
  });
  el('btn-settings').addEventListener('click', openSettings);

  document.addEventListener('click', (event) => {
    const trigger = actionTrigger(event);
    if (!trigger) return;
    const action = trigger.dataset.action;
    if (action === 'profile') {
      openProfile();
    } else if (action === 'play') {
      startLevel(nextLevelIndex(), 'campaign');
    } else if (action === 'levels') {
      renderLevels();
      showScreen('levels');
    } else if (action === 'mirror') {
      renderMirrorLevels(currentMirrorVariant);
      showScreen('mirror');
    } else if (action === 'daily') {
      startDaily();
    } else if (action === 'sandbox') {
      startSandbox();
    } else if (action === 'achievements') {
      openAchievements();
    } else if (action === 'gallery') {
      openGallery();
    } else if (action === 'shamsa') {
      showScreen('shamsa');
    } else if (action === 'back-to-menu') {
      renderMenu();
      showScreen('menu');
    } else if (action === 'back-to-levels') {
      if (mode === 'bonus') {
        renderMenu();
        showScreen('menu');
        openProfile();
      } else if (mode === 'mirror') {
        renderMirrorLevels(currentMirrorVariant);
        showScreen('mirror');
      } else {
        renderLevels();
        showScreen('levels');
      }
    } else if (action === 'undo') {
      doUndo();
    } else if (action === 'redo') {
      doRedo();
    } else if (action === 'hint') {
      doHint();
    } else if (action === 'knowledge-assist') {
      openKnowledgeCategories();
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
      if (mode === 'bonus') {
        renderMenu();
        showScreen('menu');
        openProfile();
      } else if (mode === 'mirror') {
        renderMirrorLevels(currentMirrorVariant);
        showScreen('mirror');
      } else {
        renderLevels();
        showScreen('levels');
      }
      return true;
    }
    if (document.querySelector('[data-screen="levels"]').classList.contains('is-active')) {
      renderMenu();
      showScreen('menu');
      return true;
    }
    if (document.querySelector('[data-screen="mirror"]')?.classList.contains('is-active')) {
      renderMenu();
      showScreen('menu');
      return true;
    }
    if (document.querySelector('[data-screen="shamsa"]')?.classList.contains('is-active')) {
      renderMenu();
      showScreen('menu');
      return true;
    }
    if (document.querySelector('[data-screen="tutorial"]')?.classList.contains('is-active')) {
      renderMenu();
      showScreen('menu');
      return true;
    }
    return false;
  }

  document.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    const mod = event.metaKey || event.ctrlKey;
    if (event.altKey) return;
    if (!mod && key === 'escape') {
      handleBack();
      return;
    }
    if (!document.querySelector('[data-screen="game"]').classList.contains('is-active')) return;
    if (mod && key === 'z') {
      event.preventDefault();
      if (event.shiftKey) doRedo();
      else doUndo();
      return;
    }
    if (mod && key === 'y') {
      event.preventDefault();
      doRedo();
      return;
    }
    if (mod) return;
    if (key === 'z') {
      if (event.shiftKey) doRedo();
      else doUndo();
    } else if (key === 'y') doRedo();
    else if (key === 'r') doReset();
    else if (key === 'h') doHint();
  });

  window.addEventListener('resize', () => {
    if (level) resizeBoard();
    if (shamsaStudio && document.querySelector('[data-screen="shamsa"]')?.classList.contains('is-active')) {
      shamsaStudio.resize();
    }
    if (tutorialRenderer && document.querySelector('[data-screen="tutorial"]')?.classList.contains('is-active')) {
      resizeTutorialBoard();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && activeKnowledgeQuestion) updateKnowledgeTimer();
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
  renderMirrorLevels('full');
  if (tutorialCanvas && !store.getSetting('tutorialDone', false)) {
    startTutorial(0);
  } else {
    showScreen('menu');
  }

  return {
    store,
    i18n,
    renderer,
    tutorialRenderer,
    get state() {
      return state;
    },
    get level() {
      return level;
    },
    startLevel,
    startMirrorLevel,
    startTutorial,
    renderLevels,
    renderMirrorLevels,
    handleBack,
  };
}

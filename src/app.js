import { App } from '@capacitor/app';
import { LEVELS, CHAPTERS } from './data/levels.js';
import { MIRROR_LEVELS, MIRROR_VARIANTS } from './data/mirror-levels.js';
import { BRIDGE_LEVELS } from './data/bridge-levels.js';
import { partnerColorOf } from './core/symmetry.js';
import { normalizeLevel } from './core/level.js';
import { generateLevel } from './core/generator.js';
import { createBonusLevel } from './core/bonus.js';
import { resolveHint, capStarsForHints } from './core/hint.js';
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
import { createStore, MAX_BACKUP_BYTES, parseBackupJson } from './store.js';
import { createAudio } from './audio.js';
import { VERSION } from './version.js';
import { UPDATER_ENABLED } from './core/build-variant.js';
import { fetchLatestAndroidRelease, findLatestAndroidAsset, compareVersions, releaseNotesExcerpt, isTransientReleaseCheckError } from './core/release-update.js';
import { formatDownloadProgress, downloadProgressDetails, formatDownloadSizes, isQueuedForWifi, createSpeedTracker, formatDownloadSpeed } from './core/download-progress.js';
import { selectWhatsNew } from './core/whats-new.js';
import {
  shouldCheckNow,
  decideUpdateAction,
  classifyDownloadFailure,
  decideDownloadRetry,
  normalizeVerificationOutcome,
  pausedReasonKind,
  UPDATE_SNOOZE_MS,
} from './core/update-policy.js';
import { triggerHaptic, isNative, shareTextFile, shareImageFile, shareText as shareNativeText } from './native.js';
import { GerehUpdater } from './native-updater.js';
import { exportBackupFile, downloadTextFile, isShareCancelled } from './backup-export.js';
import { navigateBackFromGame } from './screens/navigation.js';
import { renderMirrorLevelsScreen } from './screens/mirror.js';
import { exportImageDataUrl, sharePlainText, svgMarkupToPngDataUrl } from './screens/media-export.js';
import { resolveEffectiveReducedMotion } from './core/reduced-motion.js';
import { computeBoardProgress, formatElapsedTime } from './screens/hud.js';
import { actionTrigger } from './ui/action-target.js';
import {
  KNOTWORK_PALETTES,
  KNOTWORK_BACKGROUNDS,
  KNOTWORK_LINE_STYLES,
  KNOTWORK_FRAMES,
  KNOTWORK_TILES,
  getKnotworkPalette,
} from './core/knotwork.js';
import { createKnotworkCanvas } from './render/knotwork-canvas.js';
import {
  WORKSHOP_PRESETS,
  WORKSHOP_STAGES,
  stateToWorkshopBlueprint,
  starterWorkshopBlueprint,
  renderWorkshopCanvas,
} from './core/workshop.js';
import { LIVE_DIFFICULTIES, LIVE_PATTERNS, generateValidatedLivePuzzle } from './core/live-puzzles.js';
import { localDateKey, buildMonthCalendar, buildJalaliMonthCalendar, recentArchiveKeys, formatCalendarMonthLabel, formatDateKeyForLang, calendarMonthOfKey, firstKeyOfCalendarMonth, shiftMonth } from './core/daily-calendar.js';
import { buildProgressionMap } from './core/missions.js';

let pendingUpdaterPermissionResume = null;
let updaterPermissionListenerRegistered = false;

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
  let activeTutorialPointerId = null;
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
  let bridgeLevelIndex = 0;
  let symmetryViolations = [];
  let won = false;
  let knowledgeHintUsed = false;
  let hintsUsedThisAttempt = 0;
  let activeKnowledgeQuestion = null;
  let activeKnowledgeCategory = null;
  let knowledgeDeadline = 0;
  let activeCustomDef = null;
  let activeDailyDateKey = localDateKey();
  let lastSolvedBlueprint = null;

  // Gereh 2.0 interactive screens state
  const knotworkCanvasEl = el('knotwork-canvas');
  let knotworkView = null;
  let knotworkInit = false;
  let knotworkTab = 'collections';
  let knotworkReplayTimer = null;

  const workshopCanvasEl = el('workshop-canvas');
  let workshopInit = false;
  let workshopStage = 3;
  let workshopPreset = 'shamsa';
  let workshopFolds = 8;
  let workshopGuides = true;
  let activeWorkshopBlueprint = starterWorkshopBlueprint();

  // Anchor (Gregorian key) inside the browsed daily-calendar month; the
  // displayed month is derived in the active language's calendar system
  // (Jalali for fa, Gregorian for en), so switching language keeps the
  // equivalent month.
  let dailyCalAnchorKey = localDateKey();
  let updateState = { phase: 'idle', asset: null, notes: '', progress: null, downloadId: null, errorMessage: null, errorKind: null, failureReason: null };
  let updatePollToken = 0;
  const downloadSpeedTracker = createSpeedTracker();
  let downloadSpeedBps = null;
  let updatePollPromise = null;
  let updatePollDownloadId = null;
  let updateCheckInFlight = false;
  let notificationPermission = { required: false, granted: true };
  let activeLiveDifficulty = 'balanced';
  let activeLivePattern = 'auto';
  let activeAchTab = 'classic';
  let activeMenuTab = 'home';

  /* ── helpers ─────────────────────────────────────── */
  const t = (key, vars) => i18n.t(key, vars);
  const effectiveReducedMotion = () => resolveEffectiveReducedMotion({
    hasExplicit: store.hasExplicitSetting('reducedMotion'),
    savedValue: store.getSetting('reducedMotion', false),
  });
  let knowledgeQuizPromise = null;
  const loadKnowledgeModule = () => {
    if (!knowledgeQuizPromise) {
      knowledgeQuizPromise = import('./core/knowledge-quiz.js').catch((err) => {
        knowledgeQuizPromise = null;
        throw err;
      });
    }
    return knowledgeQuizPromise;
  };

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
    if (name === 'knotwork') {
      openKnotworkWorld();
    } else if (knotworkView) {
      knotworkView.stop();
      if (knotworkReplayTimer) {
        clearInterval(knotworkReplayTimer);
        knotworkReplayTimer = null;
      }
    }
    if (name === 'workshop') {
      openWorkshopScreen();
    }
    if (name === 'daily-hub') {
      renderDailyHub();
    }
  }

  function haptic(kind) {
    if (store.getSetting('haptics', true)) triggerHaptic(kind);
  }

  let lastFocusedEl = null;

  function toastMessage(key, vars) {
    toast.textContent = t(key, vars);
    toast.hidden = false;
    toast.style.animation = 'none';
    void toast.offsetWidth;
    toast.style.animation = '';
    clearTimeout(toastMessage._timer);
    toastMessage._timer = setTimeout(() => {
      toast.hidden = true;
    }, 2200);
  }

  globalThis.addEventListener?.('gereh:storage-error', () => {
    toastMessage('toast.storageFailed');
  });
  if (!store.storageStatus().lastSaveSucceeded) {
    toastMessage('toast.storageFailed');
  }

  function openModal(html) {
    if (modal.hidden && document.activeElement instanceof HTMLElement) {
      lastFocusedEl = document.activeElement;
    }
    modalBody.innerHTML = html;
    modal.hidden = false;
    modalBody.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeModal));
    const panel = modal.querySelector('.modal__panel');
    if (panel && typeof panel.focus === 'function') {
      panel.focus({ preventScroll: true });
    }
  }

  function closeModal() {
    if (timerId) clearInterval(timerId);
    timerId = null;
    knowledgeDeadline = 0;
    activeKnowledgeQuestion = null;
    activeKnowledgeCategory = null;
    modal.hidden = true;
    modalBody.innerHTML = '';
    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function' && lastFocusedEl.isConnected) {
      lastFocusedEl.focus({ preventScroll: true });
    }
    lastFocusedEl = null;
  }

  modal.querySelector('.modal__scrim').addEventListener('click', closeModal);
  modal.querySelector('.modal__close').addEventListener('click', closeModal);

  /* ── menu ────────────────────────────────────────── */
  const MENU_TABS = ['home', 'games', 'create', 'me'];

  function setMenuTab(tab, { focus = false } = {}) {
    if (!MENU_TABS.includes(tab)) return;
    activeMenuTab = tab;
    document.querySelectorAll('[data-menu-tab]').forEach((button) => {
      const selected = button.dataset.menuTab === tab;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      if (selected && focus) button.focus({ preventScroll: true });
    });
    document.querySelectorAll('[data-menu-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.menuPanel !== tab;
    });
  }

  function initMenuTabs() {
    const tabs = [...document.querySelectorAll('[data-menu-tab]')];
    tabs.forEach((button, index) => {
      button.addEventListener('click', () => {
        if (button.dataset.menuTab !== activeMenuTab) audio.select();
        setMenuTab(button.dataset.menuTab);
      });
      button.addEventListener('keydown', (event) => {
        const rtl = document.documentElement.dir === 'rtl';
        let nextIndex = null;
        if (event.key === 'ArrowRight') nextIndex = index + (rtl ? -1 : 1);
        else if (event.key === 'ArrowLeft') nextIndex = index + (rtl ? 1 : -1);
        else if (event.key === 'Home') nextIndex = 0;
        else if (event.key === 'End') nextIndex = tabs.length - 1;
        if (nextIndex === null) return;
        event.preventDefault();
        const wrapped = (nextIndex + tabs.length) % tabs.length;
        audio.select();
        setMenuTab(tabs[wrapped].dataset.menuTab, { focus: true });
      });
    });
    setMenuTab(activeMenuTab);
  }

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
    const bridgeBadge = el('menu-bridge');
    if (bridgeBadge) {
      const bridgeDone = BRIDGE_LEVELS.filter((def) => store.isBridgeDone(def.id)).length;
      bridgeBadge.textContent = `${i18n.num(bridgeDone)}/${i18n.num(BRIDGE_LEVELS.length)}`;
    }
    const kw = store.knotworkUnlocks();
    const knotworkCount = `${i18n.num(kw.unlockedCount)}/${i18n.num(kw.totalTiles)}`;
    const knotworkBadge = el('menu-knotwork');
    if (knotworkBadge) knotworkBadge.textContent = knotworkCount;
    const homeKnotworkBadge = el('menu-home-knotwork');
    if (homeKnotworkBadge) homeKnotworkBadge.textContent = knotworkCount;

    const dailyDone = Boolean(store.dailyResult(localDateKey())?.done);
    const dailyStatus = dailyDone ? t('daily.done') : t('menu.daily.ready');
    const homeDailyStatus = el('menu-home-daily-status');
    if (homeDailyStatus) homeDailyStatus.textContent = dailyStatus;
    const gamesDailyStatus = el('menu-games-daily-status');
    if (gamesDailyStatus) {
      gamesDailyStatus.textContent = streak
        ? t('menu.streak', { days: i18n.num(streak) })
        : t('menu.daily.startStreak');
    }
    const homeDailyStreak = el('menu-home-daily-streak');
    if (homeDailyStreak) {
      homeDailyStreak.textContent = streak
        ? t('menu.streak', { days: i18n.num(streak) })
        : t('menu.daily.startStreak');
    }

    const dailyMissions = store.missions().daily;
    const mission = dailyMissions.find((item) => !item.done) || dailyMissions[dailyMissions.length - 1];
    const missionTitle = el('menu-mission-title');
    const missionStatus = el('menu-mission-status');
    if (missionTitle) {
      missionTitle.textContent = mission && !mission.done
        ? (i18n.lang === 'fa' ? mission.titleFa : mission.titleEn)
        : t('menu.mission.allDone');
    }
    if (missionStatus && mission) {
      missionStatus.textContent = mission.done
        ? t('missions.done')
        : `${i18n.num(mission.current)}/${i18n.num(mission.target)}`;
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

    const pct = totals.total ? Math.round((totals.done / totals.total) * 100) : 0;
    const progressTransform = `scaleX(${Math.max(0, Math.min(1, pct / 100))})`;
    const menuBar = el('menu-progress-fill');
    if (menuBar) menuBar.style.transform = progressTransform;
    const meMenuBar = el('menu-me-progress-fill');
    if (meMenuBar) meMenuBar.style.transform = progressTransform;
    const homeProgress = el('menu-home-progress');
    if (homeProgress) {
      homeProgress.textContent = `${t('menu.progress', { done: i18n.num(totals.done), total: i18n.num(totals.total) })} · ${t('menu.stars', { stars: i18n.num(totals.stars) })}`;
    }

    const items = [
      `<span><b>${i18n.num(totals.done)}</b>/${i18n.num(totals.total)}</span>`,
      `<span><b>${i18n.num(totals.stars)}</b> ★</span>`,
      `<span><b>${i18n.num(achievements.unlocked.length)}</b> ${i18n.lang === 'fa' ? 'نشان' : 'badges'}</span>`,
    ];
    if (streak) {
      items.push(`<span><b>${i18n.num(streak)}</b> ${t('menu.statStreak', { days: '' }).replace(/\{days\}/, '').trim()}</span>`);
    }
    stats.innerHTML = items.join('<span class="stat-sep" aria-hidden="true">·</span>');
    renderUpdateBanner();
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
    currentMirrorVariant = renderMirrorLevelsScreen({
      variantId,
      variants: MIRROR_VARIANTS,
      levels: MIRROR_LEVELS,
      el,
      t,
      num: (n) => i18n.num(n),
      escapeHtml,
      isMirrorDone: (id) => store.isMirrorDone(id),
      mirrorResult: (id) => store.mirrorResult(id),
      onSelectVariant: (nextId) => renderMirrorLevels(nextId),
      onStartLevel: (idx) => startMirrorLevel(idx),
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

  /* ── bridge (over / under) select ────────────────── */
  function renderBridgeLevels() {
    const doneCount = BRIDGE_LEVELS.filter((def) => store.isBridgeDone(def.id)).length;
    const stars = BRIDGE_LEVELS.reduce(
      (sum, def) => sum + (store.bridgeResult(def.id)?.stars || 0), 0);
    const statsEl = el('bridge-stats');
    if (statsEl) {
      statsEl.innerHTML = `<span>${t('bridge.progress', { done: i18n.num(doneCount), total: i18n.num(BRIDGE_LEVELS.length) })}</span><span class="stat-sep" aria-hidden="true">·</span><span>${i18n.num(stars)} / ${i18n.num(BRIDGE_LEVELS.length * 3)} ★</span>`;
    }
    const fillEl = el('bridge-progress-fill');
    if (fillEl) {
      fillEl.style.transform = `scaleX(${BRIDGE_LEVELS.length ? doneCount / BRIDGE_LEVELS.length : 0})`;
    }
    const grid = el('bridge-grid');
    if (!grid) return;
    grid.innerHTML = '';
    BRIDGE_LEVELS.forEach((def, idx) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      const done = store.isBridgeDone(def.id);
      const pips = Array.from({ length: 5 }, (_, k) => `<i class="${k < def.difficulty ? 'on' : ''}"></i>`).join('');
      cell.className = 'level-cell' + (done ? ' is-done' : '');
      cell.title = t(`level.${def.id}.name`, def.name);
      cell.innerHTML = `<span class="level-cell__pips">${pips}</span><span class="mirror-cell__axis" aria-hidden="true">⌒</span><span class="level-cell__size">${i18n.num(def.w)}×${i18n.num(def.h)}</span><span class="level-cell__num">${i18n.num(idx + 1)}</span>${
        done ? `<span class="level-cell__stars">${'★'.repeat(store.bridgeResult(def.id)?.stars || 1)}</span>` : ''
      }`;
      cell.addEventListener('click', () => startBridgeLevel(idx));
      grid.appendChild(cell);
    });
  }

  function openBridgeIntro(onStart) {
    openModal(`
      <div class="mirror-intro__mark" aria-hidden="true">
        <svg viewBox="0 0 28 28" width="28" height="28">
          <path d="M4 20 A10 10 0 0 1 24 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          <line x1="14" y1="4" x2="14" y2="24" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity="0.7"/>
        </svg>
      </div>
      <h3>${t('bridge.intro.title')}</h3>
      <p>${t('bridge.intro.body')}</p>
      <ul class="mirror-intro__list">
        <li>${t('bridge.intro.tip1')}</li>
        <li>${t('bridge.intro.tip2')}</li>
        <li>${t('bridge.intro.tip3')}</li>
      </ul>
      <div class="modal__actions">
        <button class="btn btn--primary" type="button" data-act="bridge-start">${t('bridge.intro.start')}</button>
      </div>
    `);
    modalBody.querySelector('[data-act="bridge-start"]')?.addEventListener('click', () => {
      store.setSetting('bridgeIntroSeen', true);
      closeModal();
      if (typeof onStart === 'function') onStart();
    });
  }

  function startBridgeLevel(index) {
    const def = BRIDGE_LEVELS[index];
    if (!def) return;
    const launch = () => startLevel(index, 'bridge', def);
    if (!store.getSetting('bridgeIntroSeen', false)) {
      openBridgeIntro(launch);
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
    activeCustomDef = customDef || null;
    if (kind === 'mirror') mirrorLevelIndex = index;
    if (kind === 'bridge') bridgeLevelIndex = index;
    mode = kind;
    level = normalizeLevel(def);
    state = createState(level);
    won = false;
    hint = null;
    symmetryViolations = [];
    knowledgeHintUsed = false;
    hintsUsedThisAttempt = 0;
    updateKnowledgeButton();
    elapsed = 0;
    startedAt = 0;

    el('game-name').textContent = t(`level.${def.id}.name`, def.name);
    if (kind === 'mirror' && def.symmetry) {
      gameBaseMeta = mirrorGameMeta(def, level);
    } else if (kind === 'bridge') {
      gameBaseMeta = `${t('bridge.title')} · ${t('game.colours', { n: i18n.num(level.colors) })}`;
    } else if (kind === 'live') {
      const uniqKey = def.uniqueness === 'unique'
        ? 'live.unique'
        : def.uniqueness === 'multiple'
          ? 'live.multiple'
          : 'live.verified';
      gameBaseMeta = `${t(uniqKey)} · ${t('game.colours', { n: i18n.num(level.colors) })}`;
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

    const { ratio: fillRatio, percent: pct } = computeBoardProgress(state);
    const gameFill = el('game-progress-fill');
    if (gameFill) {
      gameFill.style.transform = `scaleX(${fillRatio})`;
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
    const metaText = `${gameBaseMeta} · ${t('game.strands', { done: i18n.num(completeStrands), total: i18n.num(state.colors) })} · ${i18n.num(pct)}%`;
    const metaEl = el('game-meta');
    if (metaEl && metaEl.textContent !== metaText) metaEl.textContent = metaText;
  }

  function formatTime(ms) {
    return i18n.num(formatElapsedTime(ms));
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
          reducedMotion: effectiveReducedMotion(),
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
  let activePointerId = null;

  canvas.addEventListener('pointerdown', (event) => {
    if (!state || won) return;
    if (event.isPrimary === false || activePointerId !== null) return;
    audio.resume();
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Some Android WebViews throw on synthetic or cancelled pointers.
    }
    const cell = cellFromEvent(event);
    const res = pressCell(state, cell);
    if (!res.ok) {
      if (res.reason === 'wall') toastMessage('toast.wall');
      else if (res.reason === 'empty') toastMessage('toast.start');
      playError();
      return;
    }
    activePointerId = event.pointerId;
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
    else if (res.reason === 'bridge-turn') toastMessage('toast.bridgeTurn');
    else if (res.reason === 'bridge-blocked' || res.reason === 'bridge-axis' || res.reason === 'bridge-full') toastMessage('toast.bridgeBlocked');
    else if (res.reason === 'complete') toastMessage('toast.locked');
    else playError();
  }

  canvas.addEventListener('pointermove', (event) => {
    if (!dragging || !state || !state.pending) return;
    if (activePointerId !== null && event.pointerId !== activePointerId) return;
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

  const stopDrag = (event) => {
    if (event && activePointerId !== null && event.pointerId !== undefined && event.pointerId !== activePointerId) return;
    activePointerId = null;
    dragging = false;
    lastDragCell = -1;
    if (state) endStroke(state);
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
    const isHardWin = (level?.difficulty || 0) >= 4 || mode === 'mirror';
    if (isHardWin) audio.hardWin();
    else audio.win();
    haptic('success');
    renderer.spawnParticles(state);

    const profileBefore = store.playerProfile();
    const chaptersBefore = store.achievementSummary().completedChapters;
    const classicBefore = new Set(store.achievementSummary().unlocked.map((a) => a.id));
    const extBefore = new Set(store.extendedAchievements().filter((a) => a.unlocked).map((a) => a.id));
    const kwBefore = store.knotworkUnlocks();
    const stars = capStarsForHints(starsFor(state.moves), hintsUsedThisAttempt);
    const def = mode === 'mirror'
      ? MIRROR_LEVELS[mirrorLevelIndex]
      : mode === 'bridge'
        ? BRIDGE_LEVELS[bridgeLevelIndex]
        : (activeCustomDef || LEVELS[levelIndex]);
    let newBest = false;
    if (mode === 'campaign' && def) {
      const res = store.recordLevel(def.id, { time: elapsed, moves: state.moves, stars, par: par(), difficulty: level.difficulty, chapter: def.chapter });
      newBest = res.newBest;
    } else if (mode === 'mirror' && def) {
      const res = store.recordMirror(def.id, { time: elapsed, moves: state.moves, stars });
      newBest = res.newBest;
    } else if (mode === 'bridge' && def) {
      const res = store.recordBridge(def.id, { time: elapsed, moves: state.moves, stars });
      newBest = res.newBest;
    } else if (mode === 'daily') {
      const key = activeDailyDateKey || dailyKey();
      const prev = store.dailyResult(key);
      const better = !prev || prev.time == null || elapsed < prev.time;
      store.recordDaily(key, { done: true, time: elapsed, moves: state.moves });
      newBest = better;
    } else if (mode === 'live' && activeCustomDef) {
      store.recordLiveSolve(activeCustomDef);
      newBest = false;
    }

    if (mode !== 'sandbox') {
      store.recordSolveStat(mode, { stars, time: elapsed, difficulty: level?.difficulty || 1 });
    }

    let bestTime = elapsed;
    if (mode === 'campaign' && def) {
      bestTime = store.levelResult(def.id)?.bestTime ?? elapsed;
    } else if (mode === 'mirror' && def) {
      bestTime = store.mirrorResult(def.id)?.bestTime ?? elapsed;
    } else if (mode === 'bridge' && def) {
      bestTime = store.bridgeResult(def.id)?.bestTime ?? elapsed;
    } else if (mode === 'bonus') {
      const result = store.recordBonus({ time: elapsed, moves: state.moves, stars });
      newBest = result.newBest;
      bestTime = result.record.bestTime ?? elapsed;
    }

    const blueprint = stateToWorkshopBlueprint(state, {
      title: def ? t(`level.${def.id}.name`, def.name) : t('app.title'),
      palette: store.knotworkState().activePalette,
      lang: i18n.lang,
    });
    if (blueprint) {
      lastSolvedBlueprint = blueprint;
      activeWorkshopBlueprint = blueprint;
    }

    const profileAfter = store.playerProfile();
    const chaptersAfter = store.achievementSummary().completedChapters;
    const classicAfter = store.achievementSummary().unlocked;
    const extAfter = store.extendedAchievements().filter((a) => a.unlocked);
    const earnedNewBadge =
      classicAfter.some((a) => !classicBefore.has(a.id)) ||
      extAfter.some((a) => !extBefore.has(a.id));
    const kwAfter = store.knotworkUnlocks();
    const newlyUnlockedTileId = kwAfter.unlockedIds.find((id) => !kwBefore.unlockedIds.includes(id)) || null;
    const newlyUnlockedTile = newlyUnlockedTileId
      ? KNOTWORK_TILES.find((tile) => tile.id === newlyUnlockedTileId)
      : null;

    if (newlyUnlockedTile) {
      setTimeout(() => audio.pieceUnlock(), 260);
    } else if (earnedNewBadge) {
      setTimeout(() => audio.achievement(), 260);
    }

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
      const isLastBridge = mode === 'bridge' && bridgeLevelIndex >= BRIDGE_LEVELS.length - 1;
      const isBonus = mode === 'bonus';
      const isLive = mode === 'live';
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
        ${xpEarned ? `<p class="win-xp">+${i18n.num(xpEarned)} XP · ${t('win.xpEarned')}</p>` : ''}
        ${leveledUp ? `<p class="win-levelup">${t('win.levelUp', { level: i18n.num(profileAfter.level) })}</p>` : ''}
        ${newlyUnlockedTile ? `<p class="win-unlock">❖ ${t('win.newKnotworkTile')}: ${escapeHtml(i18n.lang === 'fa' ? newlyUnlockedTile.titleFa : newlyUnlockedTile.titleEn)}</p>` : ''}
        ${newGalleryTile ? `<p class="win-unlock">${t('win.galleryUnlocked')}: ${i18n.lang === 'fa' ? newGalleryTile.titleFa : newGalleryTile.titleEn}</p>` : ''}
        ${newlyUnlocked.length ? `<p class="win-unlock">${t('win.rewardUnlocked')}: ${unlockedText}</p>` : ''}
        ${isLastMirror ? `<p class="win-unlock">${t('mirror.win.last')}</p>` : ''}
        ${isLastBridge ? `<p class="win-unlock">${t('bridge.win.last')}</p>` : ''}
        <div class="win-knotwork-cta">
          <button type="button" class="btn btn--ghost" data-act="open-knotwork">${t('win.openKnotwork')}</button>
          <button type="button" class="btn btn--ghost" data-act="open-workshop">${t('win.openWorkshop')}</button>
        </div>
        <div class="modal__actions">
          <button class="btn" data-act="share">${t('win.share')}</button>
          <button class="btn" data-act="${isBonus ? 'profile' : 'levels'}">${t(isBonus ? 'bonus.backProfile' : 'win.levels')}</button>
          <button class="btn" data-act="retry">${t('win.retry')}</button>
          ${
            isLive
              ? `<button class="btn btn--primary" data-act="next-live">${t('win.nextLive')}</button>`
              : isLast || isLastMirror || isLastBridge || isBonus || mode === 'daily'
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
        saveArtBtn.addEventListener('click', async () => {
          const slug = (def?.id || 'puzzle').replace(/[^a-z0-9-]/gi, '');
          try {
            const dataUrl = await svgMarkupToPngDataUrl(shamsaPreviewSvg, 1024);
            const result = await exportImageDataUrl(`gereh-shamsa-${slug}.png`, dataUrl, {
              native: isNative(),
              shareFile: shareImageFile,
              download: triggerDataUrlDownload,
            });
            if (result.ok) {
              audio.close(1);
              toastMessage('shamsa.saved');
            } else if (!result.cancelled) {
              toastMessage('toast.exportFailed');
            }
          } catch {
            toastMessage('toast.exportFailed');
          }
        });
      }
      modalBody.querySelector('[data-act="open-knotwork"]')?.addEventListener('click', () => {
        closeModal();
        showScreen('knotwork');
        if (newlyUnlockedTileId && knotworkView) knotworkView.triggerUnlockAnim(newlyUnlockedTileId);
      });
      modalBody.querySelector('[data-act="open-workshop"]')?.addEventListener('click', () => {
        closeModal();
        showScreen('workshop');
      });
      const shareBtn = modalBody.querySelector('[data-act="share"]');
      if (shareBtn) {
        shareBtn.addEventListener('click', async () => {
          const result = await sharePlainText({ title: t('app.title'), text: shareText }, {
            native: isNative(),
            shareNative: shareNativeText,
            webShare: typeof navigator.share === 'function' ? (payload) => navigator.share(payload) : null,
            clipboard: typeof navigator.clipboard?.writeText === 'function'
              ? (value) => navigator.clipboard.writeText(value)
              : null,
          });
          if (result.ok && result.method === 'clipboard') {
            toastMessage('win.shared');
          } else if (!result.ok && !result.cancelled) {
            toastMessage('toast.shareFailed');
          }
        });
      }
      const levelsAction = modalBody.querySelector('[data-act="levels"]');
      if (levelsAction) {
        levelsAction.addEventListener('click', () => {
          closeModal();
          exitGameScreen();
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
      modalBody.querySelector('[data-act="next-live"]')?.addEventListener('click', () => {
        closeModal();
        launchLivePuzzle(activeLiveDifficulty, activeLivePattern);
      });
      const nextBtn = modalBody.querySelector('[data-act="next"]');
      if (nextBtn) {
        nextBtn.addEventListener('click', () => {
          closeModal();
          if (mode === 'daily') {
            showScreen('daily-hub');
          } else if (mode === 'mirror') {
            startMirrorLevel(mirrorLevelIndex + 1);
          } else if (mode === 'bridge') {
            startBridgeLevel(bridgeLevelIndex + 1);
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
      hint = null;
      symmetryViolations = [];
      audio.undo();
      updateHud();
    }
  }

  function doRedo() {
    if (!state) return;
    if (redo(state)) {
      hint = null;
      symmetryViolations = [];
      audio.place(3);
      updateHud();
    }
  }

  function doReset() {
    if (!state) return;
    resetStrands(state);
    hint = null;
    hintsUsedThisAttempt = 0;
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
    hintsUsedThisAttempt++;
    toastMessage(best.kind === 'conflict' ? 'toast.hintConflictCapped' : 'toast.hintCapped');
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

  async function openKnowledgeCategories() {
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

    let quizMod;
    try {
      quizMod = await loadKnowledgeModule();
    } catch {
      toastMessage('toast.knowledgeUnavailable');
      return;
    }
    const seen = store.knowledgeQuizSeenIds();
    const categories = quizMod.KNOWLEDGE_CATEGORIES.map((category) => {
      const progress = quizMod.getKnowledgeCategoryProgress(category.id, seen);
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

  async function startKnowledgeQuestion(categoryId) {
    if (timerId) clearInterval(timerId);
    timerId = null;
    let quizMod;
    try {
      quizMod = await loadKnowledgeModule();
    } catch {
      toastMessage('toast.knowledgeUnavailable');
      return;
    }
    const question = quizMod.pickKnowledgeQuestion(categoryId, store.knowledgeQuizSeenIds());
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
    return localDateKey(new Date());
  }

  function dailyDef(keyOverride = null) {
    const key = keyOverride || dailyKey();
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

  function startDailyForDate(dateKey) {
    activeDailyDateKey = dateKey || dailyKey();
    const def = dailyDef(activeDailyDateKey);
    if (!def) {
      toastMessage('toast.generatorFailed');
      return;
    }
    startLevel(-1, 'daily', def);
  }

  function startDaily() {
    startDailyForDate(dailyKey());
  }

  function renderDailyHub() {
    const today = dailyKey();
    const todayRec = store.dailyResult(today);
    const streak = store.dailyStreak();
    const todayCard = el('daily-today-card');
    if (todayCard) {
      const statusText = todayRec?.done
        ? `${t('dailyHub.solved')} · ${formatTime(todayRec.time || 0)} · ${i18n.num(todayRec.moves || 0)} ${t('game.moves')}`
        : `${t('dailyHub.streak')}: ${i18n.num(streak)}`;
      todayCard.innerHTML = `
        <div class="daily-today-card__meta">
          <strong>${t('dailyHub.today')} · ${escapeHtml(formatDateKeyForLang(today, i18n.lang))}</strong>
          <small>${escapeHtml(statusText)}</small>
        </div>
        <button class="btn btn--primary" type="button" id="daily-play-today">${t('dailyHub.playToday')}</button>
      `;
      el('daily-play-today')?.addEventListener('click', () => startDailyForDate(today));
    }

    const calMonth = calendarMonthOfKey(dailyCalAnchorKey, i18n.lang);
    const dailyProgress = store.exportData().progress.daily || {};
    const cal = i18n.lang === 'fa'
      ? buildJalaliMonthCalendar(calMonth.year, calMonth.month, dailyProgress, new Date(), 60)
      : buildMonthCalendar(calMonth.year, calMonth.month, dailyProgress, new Date(), 60);
    const calLabel = el('daily-cal-label');
    if (calLabel) calLabel.textContent = formatCalendarMonthLabel(calMonth.year, calMonth.month, i18n.lang);
    const calSummary = el('daily-cal-summary');
    if (calSummary) calSummary.textContent = t('dailyHub.monthSolved', { done: i18n.num(cal.solvedCount) });

    const wdWrap = el('daily-cal-weekdays');
    if (wdWrap) {
      wdWrap.innerHTML = t('dailyHub.weekdays').split(',').map((w) => `<span>${escapeHtml(w)}</span>`).join('');
    }
    const grid = el('daily-cal-grid');
    if (grid) {
      const blanks = Array.from({ length: cal.leadingBlanks }, () => '<span class="daily-day is-blank" aria-hidden="true"></span>');
      const cells = cal.days.map((d) => {
        const cls = [
          'daily-day',
          d.solved ? 'is-solved' : '',
          d.isToday ? 'is-today' : '',
        ].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" data-daily-date="${d.key}" ${d.playable ? '' : 'disabled'}>${i18n.num(d.day)}</button>`;
      });
      grid.innerHTML = [...blanks, ...cells].join('');
      grid.querySelectorAll('[data-daily-date]').forEach((btn) => {
        btn.addEventListener('click', () => startDailyForDate(btn.dataset.dailyDate));
      });
    }

    const arch = el('daily-archive-list');
    if (arch) {
      const keys = recentArchiveKeys(new Date(), 14);
      arch.innerHTML = keys.map((key) => {
        const rec = store.dailyResult(key);
        const solved = Boolean(rec?.done);
        return `<div class="daily-archive__row${solved ? ' is-solved' : ''}">
          <div>
            <strong>${escapeHtml(formatDateKeyForLang(key, i18n.lang))}</strong>
            <small>${solved ? `${t('dailyHub.solved')} · ${formatTime(rec.time || 0)} · ${i18n.num(rec.moves || 0)} ${t('game.moves')}` : t('dailyHub.playDay')}</small>
          </div>
          <button type="button" class="btn btn--ghost" data-archive-date="${key}">${t(solved ? 'win.retry' : 'dailyHub.playDay')}</button>
        </div>`;
      }).join('');
      arch.querySelectorAll('[data-archive-date]').forEach((btn) => {
        btn.addEventListener('click', () => startDailyForDate(btn.dataset.archiveDate));
      });
    }
  }

  /* ── live puzzles modal ──────────────────────────── */
  function launchLivePuzzle(diffId, patternId) {
    activeLiveDifficulty = diffId;
    activeLivePattern = patternId;
    const def = generateValidatedLivePuzzle({
      difficulty: diffId,
      pattern: patternId,
      seed: (Date.now() ^ hashString(`${diffId}:${patternId}`)) >>> 0,
      seenFingerprints: store.liveFingerprints(),
    });
    if (!def) {
      toastMessage('live.failed');
      return;
    }
    startLevel(-1, 'live', def);
  }

  function openLiveModal() {
    const liveData = store.exportData().progress.live || { solved: 0, uniqueSolved: 0 };
    const diffs = LIVE_DIFFICULTIES.map((d) =>
      `<button type="button" class="live-choice${d.id === activeLiveDifficulty ? ' is-active' : ''}" data-live-diff="${d.id}">${escapeHtml(i18n.lang === 'fa' ? d.fa : d.en)} (${i18n.num(d.w)}×${i18n.num(d.h)})</button>`
    ).join('');
    const pats = LIVE_PATTERNS.map((p) =>
      `<button type="button" class="live-choice${p.id === activeLivePattern ? ' is-active' : ''}" data-live-pat="${p.id}">${escapeHtml(i18n.lang === 'fa' ? p.fa : p.en)}</button>`
    ).join('');
    openModal(`
      <h3>${t('live.title')}</h3>
      <p>${t('live.sub')}</p>
      <p class="gallery-progress">${t('live.stats', { solved: i18n.num(liveData.solved || 0), unique: i18n.num(liveData.uniqueSolved || 0) })}</p>
      <div class="live-group">
        <span class="live-group__label">${t('live.difficulty')}</span>
        <div class="live-choices">${diffs}</div>
      </div>
      <div class="live-group">
        <span class="live-group__label">${t('live.pattern')}</span>
        <div class="live-choices">${pats}</div>
      </div>
      <div class="modal__actions">
        <button class="btn" type="button" data-close>${t('settings.close')}</button>
        <button class="btn btn--primary" type="button" id="live-start">${t('live.generate')}</button>
      </div>
    `);
    modalBody.querySelectorAll('[data-live-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeLiveDifficulty = btn.dataset.liveDiff;
        modalBody.querySelectorAll('[data-live-diff]').forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        audio.select();
      });
    });
    modalBody.querySelectorAll('[data-live-pat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeLivePattern = btn.dataset.livePat;
        modalBody.querySelectorAll('[data-live-pat]').forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        audio.select();
      });
    });
    modalBody.querySelector('#live-start')?.addEventListener('click', () => {
      closeModal();
      launchLivePuzzle(activeLiveDifficulty, activeLivePattern);
    });
  }

  /* ── knotwork world ("جهان گره‌های من") ───────────── */
  function showSmallToast(elTarget, key) {
    if (!elTarget) return;
    elTarget.textContent = t(key);
    elTarget.hidden = false;
    clearTimeout(elTarget._timer);
    elTarget._timer = setTimeout(() => { elTarget.hidden = true; }, 1900);
  }

  function renderKnotworkMeta() {
    const unlocks = store.knotworkUnlocks();
    const meta = el('knotwork-meta');
    if (!meta) return;
    const progressText = t('knotwork.progress', {
      done: i18n.num(unlocks.unlockedCount),
      total: i18n.num(unlocks.totalTiles),
      pct: i18n.num(unlocks.percent),
    });
    const nextText = unlocks.nextTile
      ? t('knotwork.next', { n: i18n.num(unlocks.remainingForNext) })
      : t('knotwork.nextAllDone');
    meta.textContent = `${progressText} · ${nextText}`;
  }

  function renderKnotworkPanel() {
    const panel = el('knotwork-panel');
    if (!panel) return;
    const kwState = store.knotworkState();
    const unlocks = store.knotworkUnlocks();

    el('knotwork-tabs')?.querySelectorAll('[data-kw-tab]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.kwTab === knotworkTab);
    });

    if (knotworkTab === 'collections') {
      panel.innerHTML = unlocks.collections.map((col) => `
        <div class="kw-collection-row${col.complete ? ' is-done' : ''}">
          <div class="kw-collection-row__top">
            <strong>${escapeHtml(i18n.lang === 'fa' ? col.fa : col.en)}</strong>
            <span>${i18n.num(col.done)}/${i18n.num(col.total)}</span>
          </div>
          <div class="progress-rail" aria-hidden="true">
            <span class="progress-rail__fill" style="transform:scaleX(${col.percent / 100})"></span>
          </div>
          <small>${escapeHtml(i18n.lang === 'fa' ? col.blurbFa : col.blurbEn)} · ${t('knotwork.reward', { reward: i18n.lang === 'fa' ? col.rewardFa : col.rewardEn })}</small>
        </div>
      `).join('');
      return;
    }

    if (knotworkTab === 'style') {
      panel.innerHTML = `
        <div class="kw-style-group">
          <span class="kw-style-label">${t('knotwork.palette')}</span>
          <div class="kw-pal-row">
            ${KNOTWORK_PALETTES.map((p) => `<button type="button" class="kw-pal-btn${p.id === kwState.activePalette ? ' is-active' : ''}" data-kw-pal="${p.id}"><i class="kw-pal-dot" style="background:${p.primary}"></i>${escapeHtml(i18n.lang === 'fa' ? p.fa : p.en)}</button>`).join('')}
          </div>
        </div>
        <div class="kw-style-group">
          <span class="kw-style-label">${t('knotwork.background')}</span>
          <div class="kw-pal-row">
            ${KNOTWORK_BACKGROUNDS.map((b) => `<button type="button" class="kw-pal-btn${b.id === kwState.background ? ' is-active' : ''}" data-kw-bg="${b.id}">${escapeHtml(i18n.lang === 'fa' ? b.fa : b.en)}</button>`).join('')}
          </div>
        </div>
        <div class="kw-style-group">
          <span class="kw-style-label">${t('knotwork.lineStyle')}</span>
          <div class="kw-pal-row">
            ${KNOTWORK_LINE_STYLES.map((l) => `<button type="button" class="kw-pal-btn${l.id === kwState.lineStyle ? ' is-active' : ''}" data-kw-line="${l.id}">${escapeHtml(i18n.lang === 'fa' ? l.fa : l.en)}</button>`).join('')}
          </div>
        </div>
        <div class="kw-style-group">
          <span class="kw-style-label">${t('knotwork.density')}</span>
          <div class="kw-pal-row">
            ${[[1, 'knotwork.densityLow'], [2, 'knotwork.densityMid'], [3, 'knotwork.densityHigh']].map(([d, key]) => `<button type="button" class="kw-pal-btn${d === kwState.density ? ' is-active' : ''}" data-kw-density="${d}">${t(key)}</button>`).join('')}
          </div>
        </div>
        <div class="kw-style-group">
          <span class="kw-style-label">${t('knotwork.frame')}</span>
          <div class="kw-pal-row">
            ${KNOTWORK_FRAMES.map((f) => `<button type="button" class="kw-pal-btn${f.id === kwState.frame ? ' is-active' : ''}" data-kw-frame="${f.id}">${escapeHtml(i18n.lang === 'fa' ? f.fa : f.en)}</button>`).join('')}
          </div>
        </div>
      `;
      const syncPrefs = (patch) => {
        const next = store.updateKnotworkPrefs(patch);
        knotworkView?.setData({
          unlockedIds: store.knotworkUnlocks().unlockedIds,
          prefs: { ...next, reducedMotion: effectiveReducedMotion() },
        });
        audio.select();
        renderKnotworkPanel();
      };
      panel.querySelectorAll('[data-kw-pal]').forEach((b) => b.addEventListener('click', () => syncPrefs({ activePalette: b.dataset.kwPal })));
      panel.querySelectorAll('[data-kw-bg]').forEach((b) => b.addEventListener('click', () => syncPrefs({ background: b.dataset.kwBg })));
      panel.querySelectorAll('[data-kw-line]').forEach((b) => b.addEventListener('click', () => syncPrefs({ lineStyle: b.dataset.kwLine })));
      panel.querySelectorAll('[data-kw-density]').forEach((b) => b.addEventListener('click', () => syncPrefs({ density: Number(b.dataset.kwDensity) })));
      panel.querySelectorAll('[data-kw-frame]').forEach((b) => b.addEventListener('click', () => syncPrefs({ frame: b.dataset.kwFrame })));
      return;
    }

    const arts = kwState.artworks || [];
    if (!arts.length) {
      panel.innerHTML = `<p class="kw-gallery-empty">${t('knotwork.emptyGallery')}</p>`;
      return;
    }
    panel.innerHTML = arts.map((art) => `
      <div class="kw-art-row">
        <div class="kw-art-row__meta">
          <strong>${escapeHtml(art.name)}</strong>
          <small>${i18n.num(art.tileCount)} · ${i18n.num(art.percent)}% · ${escapeHtml(art.createdAt)}</small>
        </div>
        <div class="kw-art-row__actions">
          <button type="button" class="btn btn--ghost" data-kw-load="${art.id}">${t('profile.equip')}</button>
          <button type="button" class="btn btn--ghost" data-kw-rename="${art.id}">${t('knotwork.rename')}</button>
          <button type="button" class="btn btn--ghost" data-kw-del="${art.id}">${t('knotwork.delete')}</button>
        </div>
      </div>
    `).join('');
    panel.querySelectorAll('[data-kw-load]').forEach((b) => b.addEventListener('click', () => {
      const art = arts.find((x) => x.id === b.dataset.kwLoad);
      if (!art) return;
      const next = store.updateKnotworkPrefs({
        activePalette: art.palette,
        background: art.background,
        lineStyle: art.lineStyle,
        density: art.density,
        frame: art.frame,
      });
      knotworkView?.setData({
        unlockedIds: store.knotworkUnlocks().unlockedIds,
        prefs: { ...next, reducedMotion: effectiveReducedMotion() },
      });
      audio.select();
    }));
    panel.querySelectorAll('[data-kw-rename]').forEach((b) => b.addEventListener('click', () => {
      const art = arts.find((x) => x.id === b.dataset.kwRename);
      if (!art) return;
      openModal(`
        <h3>${t('knotwork.rename')}</h3>
        <input id="kw-rename-input" type="text" maxlength="60" value="${escapeHtml(art.name)}" style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--line);background:var(--panel);color:var(--ink);font:inherit" />
        <div class="modal__actions">
          <button type="button" class="btn" data-close>${t('settings.no')}</button>
          <button type="button" class="btn btn--primary" id="kw-rename-ok">${t('workshop.save')}</button>
        </div>
      `);
      modalBody.querySelector('#kw-rename-ok')?.addEventListener('click', () => {
        const val = modalBody.querySelector('#kw-rename-input')?.value || '';
        store.renameKnotworkArtwork(art.id, val);
        closeModal();
        renderKnotworkPanel();
      });
    }));
    panel.querySelectorAll('[data-kw-del]').forEach((b) => b.addEventListener('click', () => {
      store.deleteKnotworkArtwork(b.dataset.kwDel);
      audio.undo();
      renderKnotworkPanel();
    }));
  }

  function openKnotworkWorld() {
    if (!knotworkCanvasEl) return;
    if (!knotworkView) {
      knotworkView = createKnotworkCanvas(knotworkCanvasEl, {
        onSelectTile: (tile, unlocked) => {
          const tip = el('knotwork-tile-tip');
          if (!tip) return;
          if (!tile) {
            tip.hidden = true;
            return;
          }
          const name = i18n.lang === 'fa' ? tile.titleFa : tile.titleEn;
          tip.textContent = unlocked
            ? `${name} · ${i18n.num(tile.folds)}`
            : `${name} · ${t('knotwork.lockedTile')}`;
          tip.hidden = false;
          audio.select();
        },
      });
    }
    const unlocks = store.knotworkUnlocks();
    const prefs = store.knotworkState();
    store.markKnotworkSeen(unlocks.unlockedIds);
    knotworkView.setData({
      catalog: KNOTWORK_TILES,
      unlockedIds: unlocks.unlockedIds,
      prefs: { ...prefs, reducedMotion: effectiveReducedMotion() },
    });
    renderKnotworkMeta();
    renderKnotworkPanel();

    if (!knotworkInit) {
      knotworkInit = true;
      el('knotwork-zoom-in')?.addEventListener('click', () => knotworkView?.zoomBy(1.25));
      el('knotwork-zoom-out')?.addEventListener('click', () => knotworkView?.zoomBy(0.8));
      el('knotwork-fit')?.addEventListener('click', () => {
        knotworkView?.fitView();
        audio.tap();
      });
      el('knotwork-replay')?.addEventListener('click', () => {
        const list = store.knotworkUnlocks().unlockedIds;
        if (knotworkReplayTimer) clearInterval(knotworkReplayTimer);
        let step = 1;
        knotworkView?.setGrowthLimit(1);
        knotworkView?.fitView();
        knotworkReplayTimer = setInterval(() => {
          step++;
          knotworkView?.setGrowthLimit(step);
          if (step >= list.length) {
            clearInterval(knotworkReplayTimer);
            knotworkReplayTimer = null;
            knotworkView?.setGrowthLimit(Infinity);
          }
        }, Math.max(90, Math.min(260, 2400 / Math.max(1, list.length))));
      });
      el('knotwork-save')?.addEventListener('click', () => {
        const count = (store.knotworkState().artworks?.length || 0) + 1;
        store.saveKnotworkArtwork({ name: t('knotwork.defaultName', { n: i18n.num(count) }) });
        audio.achievement();
        showSmallToast(el('knotwork-toast'), 'knotwork.saved');
        knotworkTab = 'gallery';
        renderKnotworkPanel();
      });
      el('knotwork-export')?.addEventListener('click', async () => {
        const dataUrl = knotworkView?.exportPng(1440);
        if (!dataUrl) return;
        const result = await exportImageDataUrl(`gereh-knotwork-${Date.now()}.png`, dataUrl, {
          native: isNative(),
          shareFile: shareImageFile,
          download: triggerDataUrlDownload,
        });
        if (result.ok) {
          audio.close(1);
          showSmallToast(el('knotwork-toast'), 'knotwork.exported');
        } else if (!result.cancelled) {
          showSmallToast(el('knotwork-toast'), 'toast.exportFailed');
        }
      });
      el('knotwork-share')?.addEventListener('click', async () => {
        const dataUrl = knotworkView?.exportPng(1440);
        if (!dataUrl) return;
        const result = await exportImageDataUrl(`gereh-knotwork-${Date.now()}.png`, dataUrl, {
          native: isNative(),
          shareFile: shareImageFile,
          download: triggerDataUrlDownload,
        });
        if (result.ok) {
          audio.close(1);
          showSmallToast(el('knotwork-toast'), 'knotwork.exported');
        } else if (!result.cancelled) {
          showSmallToast(el('knotwork-toast'), 'toast.shareFailed');
        }
      });
      el('knotwork-tabs')?.querySelectorAll('[data-kw-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          knotworkTab = btn.dataset.kwTab;
          renderKnotworkPanel();
          audio.tap();
        });
      });
    }
    knotworkView.start();
    knotworkView.fitView();
  }

  /* ── architecture workshop ("کارگاه گره") ──────────── */
  function renderWorkshop() {
    if (!workshopCanvasEl) return;
    const pal = getKnotworkPalette(store.knotworkState().activePalette);
    const size = 560;
    workshopCanvasEl.width = size;
    workshopCanvasEl.height = size;
    renderWorkshopCanvas(workshopCanvasEl, activeWorkshopBlueprint, {
      size,
      dpr: 1,
      stage: workshopStage,
      preset: workshopPreset,
      folds: workshopFolds,
      showGuides: workshopGuides,
      palette: pal,
    });
    const srcEl = el('workshop-source');
    if (srcEl) {
      srcEl.textContent = lastSolvedBlueprint ? t('workshop.sourceSolved') : t('workshop.sourceStarter');
    }
    const stageWrap = el('workshop-stages');
    if (stageWrap) {
      stageWrap.innerHTML = WORKSHOP_STAGES.map((s) =>
        `<button type="button" class="workshop__stage-btn${s.id === workshopStage ? ' is-active' : ''}" data-ws-stage="${s.id}">${escapeHtml(i18n.lang === 'fa' ? s.fa : s.en)}</button>`
      ).join('');
      stageWrap.querySelectorAll('[data-ws-stage]').forEach((b) => {
        b.addEventListener('click', () => {
          workshopStage = Number(b.dataset.wsStage);
          audio.select();
          renderWorkshop();
        });
      });
    }
    const noteEl = el('workshop-stage-note');
    const activeStage = WORKSHOP_STAGES.find((s) => s.id === workshopStage) || WORKSHOP_STAGES[3];
    if (noteEl) noteEl.textContent = i18n.lang === 'fa' ? activeStage.noteFa : activeStage.noteEn;

    const presetWrap = el('workshop-presets');
    if (presetWrap) {
      presetWrap.innerHTML = WORKSHOP_PRESETS.map((p) =>
        `<button type="button" class="${p.id === workshopPreset ? 'is-active' : ''}" data-ws-preset="${p.id}">${escapeHtml(i18n.lang === 'fa' ? p.fa : p.en)}</button>`
      ).join('');
      presetWrap.querySelectorAll('[data-ws-preset]').forEach((b) => {
        b.addEventListener('click', () => {
          workshopPreset = b.dataset.wsPreset;
          audio.select();
          renderWorkshop();
        });
      });
    }
    const foldsWrap = el('workshop-folds');
    if (foldsWrap) {
      foldsWrap.innerHTML = [4, 6, 8, 12].map((f) =>
        `<button type="button" class="${f === workshopFolds ? 'is-active' : ''}" data-ws-fold="${f}">${i18n.num(f)}</button>`
      ).join('');
      foldsWrap.querySelectorAll('[data-ws-fold]').forEach((b) => {
        b.addEventListener('click', () => {
          workshopFolds = Number(b.dataset.wsFold);
          audio.select();
          renderWorkshop();
        });
      });
    }
    const savedWrap = el('workshop-saved');
    if (savedWrap) {
      const items = store.workshopItems();
      savedWrap.innerHTML = items.length
        ? items.map((it) => `<button type="button" class="workshop__saved-item" data-ws-item="${it.id}">✦ ${escapeHtml(it.title)}</button>`).join('')
        : `<small class="kw-gallery-empty">${t('workshop.emptyGallery')}</small>`;
      savedWrap.querySelectorAll('[data-ws-item]').forEach((b) => {
        b.addEventListener('click', () => {
          const found = items.find((x) => x.id === b.dataset.wsItem);
          if (!found) return;
          activeWorkshopBlueprint = found;
          workshopPreset = found.preset || 'shamsa';
          workshopFolds = found.folds || 8;
          audio.select();
          renderWorkshop();
        });
      });
    }
    el('workshop-guide')?.classList.toggle('is-active', workshopGuides);
  }

  function openWorkshopScreen() {
    if (!workshopInit) {
      workshopInit = true;
      el('workshop-guide')?.addEventListener('click', () => {
        workshopGuides = !workshopGuides;
        audio.tap();
        renderWorkshop();
      });
      el('workshop-save')?.addEventListener('click', () => {
        store.saveWorkshopItem({
          ...activeWorkshopBlueprint,
          preset: workshopPreset,
          folds: workshopFolds,
          palette: store.knotworkState().activePalette,
        });
        audio.achievement();
        showSmallToast(el('workshop-toast'), 'workshop.saved');
        renderWorkshop();
      });
      el('workshop-export')?.addEventListener('click', async () => {
        if (!workshopCanvasEl) return;
        const out = document.createElement('canvas');
        out.width = 1280;
        out.height = 1280;
        renderWorkshopCanvas(out, activeWorkshopBlueprint, {
          size: 1280,
          dpr: 1,
          stage: workshopStage,
          preset: workshopPreset,
          folds: workshopFolds,
          showGuides: workshopGuides,
          palette: getKnotworkPalette(store.knotworkState().activePalette),
        });
        const result = await exportImageDataUrl(`gereh-workshop-${Date.now()}.png`, out.toDataURL('image/png'), {
          native: isNative(),
          shareFile: shareImageFile,
          download: triggerDataUrlDownload,
        });
        if (result.ok) {
          audio.close(1);
          showSmallToast(el('workshop-toast'), 'knotwork.exported');
        } else if (!result.cancelled) {
          showSmallToast(el('workshop-toast'), 'toast.exportFailed');
        }
      });
    }
    renderWorkshop();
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
        '<div class="profile-card__xp"><b>' + i18n.num(profile.xp) + ' XP</b><span>' + t('profile.nextLevel', { xp: i18n.num(profile.nextLevelXp - profile.currentLevelXp) }) + '</span></div>' +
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

  function openAchievements(tab = activeAchTab) {
    activeAchTab = tab;
    const summary = store.achievementSummary();
    const extended = store.extendedAchievements();
    const missions = store.missions();
    const mapRows = buildProgressionMap(store.exportData().progress, CHAPTERS, LEVELS);

    let bodyHtml = '';
    if (tab === 'classic') {
      bodyHtml = `<div class="achievement-list">${summary.achievements.map((achievement) => {
        const title = i18n.lang === 'fa' ? achievement.fa : achievement.en;
        const description = i18n.lang === 'fa' ? achievement.descriptionFa : achievement.descriptionEn;
        return `<div class="achievement-row ${achievement.unlocked ? 'is-unlocked' : 'is-locked'}">
          <span class="achievement-row__icon">${achievement.unlocked ? '✦' : '◇'}</span>
          <span class="achievement-row__body"><b>${title}</b><small>${description}</small></span>
          <span class="achievement-row__status">${achievement.unlocked ? t('achievements.unlocked') : t('achievements.locked')}</span>
        </div>`;
      }).join('')}</div>`;
    } else if (tab === 'extended') {
      bodyHtml = `<div class="achievement-list">${extended.map((achievement) => {
        const title = i18n.lang === 'fa' ? achievement.fa : achievement.en;
        const description = i18n.lang === 'fa' ? achievement.descriptionFa : achievement.descriptionEn;
        return `<div class="achievement-row ${achievement.unlocked ? 'is-unlocked' : 'is-locked'}">
          <span class="achievement-row__icon">${achievement.unlocked ? '❖' : '◇'}</span>
          <span class="achievement-row__body"><b>${title}</b><small>${description}</small></span>
          <span class="achievement-row__status">${achievement.unlocked ? t('achievements.unlocked') : t('achievements.locked')}</span>
        </div>`;
      }).join('')}</div>`;
    } else if (tab === 'missions') {
      const renderMissionRows = (list) => list.map((m) => `
        <div class="achievement-row ${m.done ? 'is-unlocked' : ''}">
          <span class="achievement-row__icon">${m.done ? '✓' : '◎'}</span>
          <span class="achievement-row__body">
            <b>${escapeHtml(i18n.lang === 'fa' ? m.titleFa : m.titleEn)}</b>
            <small>${escapeHtml(i18n.lang === 'fa' ? m.rewardFa : m.rewardEn)}</small>
          </span>
          <span class="achievement-row__status">${m.done ? t('missions.done') : `${i18n.num(m.current)}/${i18n.num(m.target)}`}</span>
        </div>
      `).join('');
      bodyHtml = `
        <h4 style="margin:6px 0">${t('missions.daily')}</h4>
        <div class="achievement-list">${renderMissionRows(missions.daily)}</div>
        <h4 style="margin:12px 0 6px">${t('missions.weekly')}</h4>
        <div class="achievement-list">${renderMissionRows(missions.weekly)}</div>
      `;
    } else {
      bodyHtml = `<div class="map-list">${mapRows.map((ch) => `
        <div class="map-node${ch.complete ? ' is-done' : ''}">
          <div class="map-node__top">
            <strong>${i18n.num(ch.id)}. ${escapeHtml(t(`chapter.${ch.id}.name`, ch.name))}</strong>
            <span>${i18n.num(ch.done)}/${i18n.num(ch.total)} · ${i18n.num(ch.stars)}★</span>
          </div>
          <div class="progress-rail" aria-hidden="true">
            <span class="progress-rail__fill" style="transform:scaleX(${ch.percent / 100})"></span>
          </div>
        </div>
      `).join('')}</div>`;
    }

    openModal(`<h3>${t('achievements.title')}</h3>
      <div class="achievement-summary">
        <strong>${i18n.num(summary.xp)} XP</strong>
        <span>${t('achievements.progress', { done: i18n.num(summary.unlocked.length), total: i18n.num(summary.achievements.length) })}</span>
      </div>
      <div class="segmented ach-tabs" role="tablist">
        <button type="button" data-ach-tab="classic" class="${tab === 'classic' ? 'is-active' : ''}">${t('achievements.tabClassic')}</button>
        <button type="button" data-ach-tab="extended" class="${tab === 'extended' ? 'is-active' : ''}">${t('achievements.tabExtended')}</button>
        <button type="button" data-ach-tab="missions" class="${tab === 'missions' ? 'is-active' : ''}">${t('achievements.tabMissions')}</button>
        <button type="button" data-ach-tab="map" class="${tab === 'map' ? 'is-active' : ''}">${t('achievements.tabMap')}</button>
      </div>
      ${bodyHtml}
      <div class="modal__actions"><button class="btn btn--primary" data-close>${t('settings.close')}</button></div>`);
    modalBody.querySelectorAll('[data-ach-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.select();
        openAchievements(btn.dataset.achTab);
      });
    });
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
      el('shamsa-save')?.addEventListener('click', async () => {
        if (!shamsaStudio.hasStrokes) {
          showShamsaToast('shamsa.empty');
          return;
        }
        const result = await exportImageDataUrl(`gereh-shamsa-${Date.now()}.png`, shamsaStudio.exportPng(), {
          native: isNative(),
          shareFile: shareImageFile,
          download: triggerDataUrlDownload,
        });
        if (result.ok) {
          showShamsaToast('shamsa.saved');
          audio.close(1);
        } else if (!result.cancelled) {
          showShamsaToast('toast.exportFailed');
        }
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
    shamsaStudio?.setReducedMotion(effectiveReducedMotion());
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
          reducedMotion: effectiveReducedMotion(),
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
      if (event.isPrimary === false || activeTutorialPointerId !== null) return;
      audio.resume();
      try {
        tutorialCanvas.setPointerCapture(event.pointerId);
      } catch {
        // Ignore capture errors on synthetic pointers.
      }
      const cell = tutorialCellFromEvent(event);
      const res = pressCell(tutorialState, cell);
      if (!res.ok) {
        audio.error();
        tutorialRenderer?.bump(0.5);
        return;
      }
      activeTutorialPointerId = event.pointerId;
      tutorialDragging = true;
      tutorialLastCell = cell;
    });

    tutorialCanvas.addEventListener('pointermove', (event) => {
      if (!tutorialDragging || !tutorialState || !tutorialState.pending) return;
      if (activeTutorialPointerId !== null && event.pointerId !== activeTutorialPointerId) return;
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

    const stopTutorialDrag = (event) => {
      if (event && event.pointerId !== undefined && activeTutorialPointerId !== null && event.pointerId !== activeTutorialPointerId) return;
      activeTutorialPointerId = null;
      tutorialDragging = false;
      tutorialLastCell = -1;
      if (tutorialState) endStroke(tutorialState);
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
    // Load the step before showing the screen: showScreen starts the
    // render loop, which bails out while tutorialState is still null,
    // leaving a blank canvas for first-time users.
    loadTutorialStep(index);
    showScreen('tutorial');
    startTutorialLoop();
  }

  /* ── automatic updates ───────────────────────────── */
  function updatePrefs() {
    return {
      autoCheck: store.getSetting('autoUpdateCheck', true),
      autoDownload: store.getSetting('autoDownloadUpdate', true),
      allowMetered: store.getSetting('updateOnMetered', false),
    };
  }

  async function syncNativeUpdatePrefs() {
    if (!UPDATER_ENABLED) return;
    if (!isNative()) return;
    try {
      await GerehUpdater.syncUpdatePreferences({
        autoCheck: updatePrefs().autoCheck,
        autoDownload: updatePrefs().autoDownload,
        allowMetered: updatePrefs().allowMetered,
        lang: i18n.lang,
        snoozedVersion: store.getSetting('updateSnoozedVersion', null),
        snoozedUntil: store.getSetting('updateSnoozedUntil', 0),
      });
    } catch {
      // Native sync is best-effort; in-app updates keep working without it.
    }
  }

  async function refreshNotificationPermission() {
    if (!isNative()) {
      notificationPermission = { required: false, granted: true };
      return notificationPermission;
    }
    try {
      notificationPermission = await GerehUpdater.getNotificationPermission();
    } catch {
      notificationPermission = { required: false, granted: false };
    }
    return notificationPermission;
  }

  function persistKnownUpdate(asset, notes) {
    store.setSetting('updateKnown', asset ? { ...asset, notes: notes || '' } : null);
  }

  function knownUpdate() {
    const known = store.getSetting('updateKnown', null);
    if (!known || typeof known.version !== 'string' || typeof known.url !== 'string') return null;
    try {
      if (compareVersions(VERSION, known.version) >= 0) return null;
    } catch {
      return null;
    }
    return known;
  }

  function renderUpdateBanner() {
    const banner = el('update-banner');
    if (!banner) return;
    if (!UPDATER_ENABLED) { banner.hidden = true; return; }
    const { phase, asset, notes, progress } = updateState;
    const visible = Boolean(asset) && ['available', 'wait-metered', 'downloading', 'paused', 'verifying', 'verify-pending', 'retry-waiting', 'ready', 'failed'].includes(phase);
    banner.hidden = !visible;
    if (!visible) return;

    const version = i18n.num(asset.version);
    const textKeys = {
      available: 'update.banner.available',
      'wait-metered': 'update.banner.waitMetered',
      downloading: 'update.banner.downloading',
      paused: 'update.banner.paused',
      verifying: 'update.banner.verifying',
      'verify-pending': 'update.banner.verifyPending',
      'retry-waiting': 'update.banner.retryWaiting',
      ready: 'update.banner.ready',
      failed: 'update.banner.failed',
    };
    const bannerTextKey = phase === 'paused' && pausedReasonKind(progress?.reason) === 'waiting-network'
      ? 'update.banner.waitingNetwork'
      : textKeys[phase] || 'update.banner.available';
    el('update-banner-text').textContent = phase === 'failed' && updateState.errorMessage
      ? updateState.errorMessage
      : t(bannerTextKey, { version });

    const notesEl = el('update-banner-notes');
    notesEl.hidden = !notes;
    notesEl.textContent = notes || '';

    renderProgressView({
      progress: 'update-banner-progress',
      fill: 'update-banner-progress-fill',
      percent: 'update-banner-percent',
      sizes: 'update-banner-sizes',
    });

    const hint = el('update-banner-hint');
    hint.hidden = !(isNative() && notificationPermission.required && !notificationPermission.granted
      && ['available', 'wait-metered', 'ready'].includes(phase));

    const primary = el('update-banner-primary');
    const primaryLabels = {
      available: 'update.banner.download',
      'wait-metered': 'update.banner.download',
      paused: 'update.banner.resume',
      'verify-pending': 'update.banner.retry',
      'retry-waiting': 'update.banner.retry',
      failed: 'update.banner.retry',
      ready: 'update.banner.install',
    };
    primary.hidden = !primaryLabels[phase];
    if (primaryLabels[phase]) primary.textContent = t(primaryLabels[phase]);
    el('update-banner-later').hidden = phase === 'verifying';
  }

  function renderProgressView(ids) {
    const progressEl = el(ids.progress);
    if (!progressEl) return;
    const { phase, asset, progress } = updateState;
    const details = downloadProgressDetails(progress);
    const showProgress = ['downloading', 'paused', 'verifying', 'verify-pending'].includes(phase);
    const percentage = ['verifying', 'verify-pending'].includes(phase) ? 100 : details.percentage;
    progressEl.hidden = !showProgress;
    progressEl.classList.toggle('is-indeterminate', showProgress && percentage === null);
    if (percentage === null) progressEl.removeAttribute('aria-valuenow');
    else progressEl.setAttribute('aria-valuenow', String(percentage));
    if (asset) {
      progressEl.setAttribute('aria-label',
        t('update.banner.downloading', { version: i18n.num(asset.version) }));
    }
    el(ids.fill).style.transform =
      `scaleX(${percentage === null ? 0.35 : Math.max(0, Math.min(1, percentage / 100))})`;
    el(ids.percent).textContent =
      showProgress && percentage !== null ? `${i18n.num(percentage)}٪` : '';
    const sizeText = showProgress
      ? formatDownloadSizes(progress, t, (value) => i18n.num(Number(value)))
      : '';
    const speedText = phase === 'downloading'
      ? formatDownloadSpeed(downloadSpeedBps, t, (value) => i18n.num(Number(value)))
      : '';
    const sizes = [sizeText, speedText].filter(Boolean).join(' · ');
    const sizesEl = el(ids.sizes);
    sizesEl.hidden = !sizes;
    sizesEl.textContent = sizes;
  }

  // The About modal mirrors the exact same update state as the Home banner,
  // so a download started automatically (or from the banner) shows its
  // progress bar here too, and reopening the modal re-attaches to it.
  function renderAboutUpdate() {
    const status = el('about-update-status');
    const button = el('about-update');
    if (!status || !button) return;
    const { phase, asset, progress, errorMessage } = updateState;
    const version = asset ? i18n.num(asset.version) : '';
    const statusByPhase = {
      checking: t('about.updateChecking'),
      current: t('about.updateCurrent'),
      available: t('about.updateFound', { version }),
      snoozed: t('about.updateFound', { version }),
      'wait-metered': t('update.banner.waitMetered', { version }),
      downloading: formatDownloadProgress(progress, t, (value) => i18n.num(Number(value))),
      paused: formatDownloadProgress(
        { ...progress, status: 'paused' }, t, (value) => i18n.num(Number(value))),
      verifying: t('about.updateVerifying'),
      'verify-pending': errorMessage || t('about.updateChecksumNetworkFailed'),
      'retry-waiting': t('about.updateRetryWaiting'),
      ready: t('update.banner.ready', { version }),
      installing: t('about.updateInstalling'),
      failed: errorMessage || t('about.updateFailed'),
    };
    if (statusByPhase[phase]) status.textContent = statusByPhase[phase];
    const busy = ['checking', 'downloading', 'verifying', 'installing'].includes(phase);
    button.disabled = busy;
    button.textContent = phase === 'ready'
      ? t('update.banner.install')
      : ['failed', 'verify-pending', 'retry-waiting'].includes(phase)
        ? t('update.banner.retry')
        : phase === 'paused'
          ? t('update.banner.resume')
          : t('about.update');
    renderProgressView({
      progress: 'about-update-progress',
      fill: 'about-update-progress-fill',
      percent: 'about-update-percent',
      sizes: 'about-update-sizes',
    });
    renderUpdateDiagnostics();
  }

  function updateDiagnosticsStateKey(phase) {
    return {
      idle: 'update.state.idle',
      checking: 'update.state.checking',
      current: 'update.state.current',
      available: 'update.state.available',
      'wait-metered': 'update.state.waitMetered',
      downloading: 'update.state.downloading',
      paused: 'update.state.paused',
      verifying: 'update.state.verifying',
      'verify-pending': 'update.state.verifyPending',
      'retry-waiting': 'update.state.retryWaiting',
      ready: 'update.state.ready',
      installing: 'update.state.installing',
      failed: 'update.state.failed',
      snoozed: 'update.state.snoozed',
    }[phase] || 'update.state.idle';
  }

  // Compact support diagnostics from already-persisted state only: when the
  // last successful check ran and where the update state machine stands.
  function renderUpdateDiagnostics() {
    const diagnostics = el('about-update-diagnostics');
    if (!diagnostics) return;
    const lastCheckAt = Number(store.getSetting('updateLastCheckAt', 0));
    let time = t('about.updateDiagnosticsNever');
    if (Number.isFinite(lastCheckAt) && lastCheckAt > 0) {
      try {
        time = new Intl.DateTimeFormat(i18n.lang === 'fa' ? 'fa-IR' : 'en-GB', {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(new Date(lastCheckAt));
      } catch {
        time = new Date(lastCheckAt).toLocaleString();
      }
      time = i18n.num(time);
    }
    diagnostics.textContent = t('about.updateDiagnostics', {
      time,
      state: t(updateDiagnosticsStateKey(updateState.phase)),
    });
  }

  async function refreshNativeUpdateDiagnostics() {
    if (!isNative()) return;
    try {
      const state = await GerehUpdater.getUpdateState();
      const nativeLastCheckAt = Number(state?.lastCheckAt || 0);
      if (nativeLastCheckAt > Number(store.getSetting('updateLastCheckAt', 0))) {
        store.setSetting('updateLastCheckAt', nativeLastCheckAt);
      }
    } catch {
      // Diagnostics are best-effort and must never block About.
    }
    renderUpdateDiagnostics();
  }

  function setUpdatePhase(phase, patch = {}) {
    updateState = { ...updateState, ...patch, phase };
    renderUpdateBanner();
    renderAboutUpdate();
  }

  function downloadFailureMessage(reason, errorKind = null) {
    const kind = errorKind || classifyDownloadFailure(reason).kind;
    if (kind === 'insufficient-space') return t('about.updateDownloadSpaceFailed');
    if (kind === 'mismatch') return t('about.updateIntegrityFailed');
    if (kind === 'verify-transient') return t('about.updateChecksumNetworkFailed');
    return t('about.updateDownloadPermanentFailed');
  }

  async function nativeDownloadStateFor(asset) {
    if (!isNative() || !asset) return 'none';
    try {
      const state = await GerehUpdater.getUpdateState();
      const nativeLastCheckAt = Number(state?.lastCheckAt || 0);
      if (nativeLastCheckAt > Number(store.getSetting('updateLastCheckAt', 0))) {
        store.setSetting('updateLastCheckAt', nativeLastCheckAt);
      }
      if (state.version !== asset.version) return 'none';
      if (state.downloadId) updateState.downloadId = state.downloadId;
      if (state.state === 'ready') return 'ready';
      if (state.state === 'retry-waiting') return 'retry-waiting';
      if (state.state === 'failed') {
        updateState.errorKind = state.failureKind || null;
        updateState.failureReason = state.failureReason ?? null;
        updateState.errorMessage = downloadFailureMessage(
          state.failureReason, state.failureKind);
        return 'failed';
      }
      if (['downloading', 'verify-pending'].includes(state.state) && state.downloadId) {
        try {
          const status = await GerehUpdater.getDownloadStatus({ downloadId: state.downloadId });
          updateState.progress = status;
          if (status.status === 'successful') {
            return state.state === 'verify-pending' ? 'verify-pending' : 'verifying';
          }
          if (status.status === 'failed') {
            // The completion receiver may have been missed while the app
            // was closed: classify/schedule the bounded retry now instead
            // of settling straight into a manual-only failure.
            updateState.failureReason = status.reason ?? null;
            try {
              const outcome = await GerehUpdater.handleDownloadFailure({
                downloadId: state.downloadId,
                reason: status.reason ?? null,
              });
              updateState.errorKind = outcome?.kind || null;
              if (outcome?.retryScheduled) return 'retry-waiting';
              updateState.errorMessage = downloadFailureMessage(
                status.reason, outcome?.kind);
            } catch {
              updateState.errorMessage = downloadFailureMessage(status.reason);
            }
            return 'failed';
          }
          if (status.status === 'paused') return 'paused';
          return 'downloading';
        } catch {
          return 'none';
        }
      }
      if (state.state === 'verify-pending') return 'verify-pending';
    } catch {
      // Fall through to a fresh decision.
    }
    return 'none';
  }

  async function applyUpdateDecision(asset, notes, { automatic = false } = {}) {
    const prefs = updatePrefs();
    let metered = false;
    if (isNative()) {
      try {
        metered = Boolean((await GerehUpdater.getNetworkStatus()).metered);
      } catch {
        metered = false;
      }
    } else if (navigator.connection?.saveData) {
      metered = true;
    }
    const downloadState = await nativeDownloadStateFor(asset);
    const decision = decideUpdateAction({
      now: Date.now(),
      currentVersion: VERSION,
      latestVersion: asset.version,
      autoDownload: prefs.autoDownload,
      allowMetered: prefs.allowMetered,
      metered,
      snoozedVersion: store.getSetting('updateSnoozedVersion', null),
      snoozedUntil: store.getSetting('updateSnoozedUntil', 0),
      lastNotifiedVersion: store.getSetting('updateLastNotifiedVersion', null),
      lastNotifiedAt: store.getSetting('updateLastNotifiedAt', 0),
      downloadState,
    });

    if (decision.action === 'current') {
      persistKnownUpdate(null);
      setUpdatePhase('idle', { asset: null, notes: '', progress: null, downloadId: null });
      return decision;
    }
    updateState.asset = asset;
    updateState.notes = notes || '';
    persistKnownUpdate(asset, notes);

    if (decision.action === 'snoozed') {
      setUpdatePhase('snoozed');
      return decision;
    }
    if (decision.action === 'ready') {
      setUpdatePhase('ready', { progress: null });
      return decision;
    }
    if (decision.action === 'downloading') {
      setUpdatePhase(updateState.progress?.status === 'paused' ? 'paused' : 'downloading');
      if (updateState.downloadId) pollUpdateDownload(updateState.downloadId, asset);
      return decision;
    }
    if (decision.action === 'verify-pending') {
      setUpdatePhase('verify-pending', {
        errorKind: 'verify-transient',
        errorMessage: t('about.updateChecksumNetworkFailed'),
      });
      // Re-verify the kept file; never download it again for a checksum
      // network error. The native layer also schedules a background retry.
      if (updateState.downloadId) pollUpdateDownload(updateState.downloadId, asset);
      return decision;
    }
    if (decision.action === 'retry-waiting') {
      setUpdatePhase('retry-waiting', { progress: null });
      return decision;
    }
    if (decision.action === 'failed') {
      setUpdatePhase('failed', {
        progress: null,
        errorMessage: updateState.errorMessage
          || downloadFailureMessage(updateState.failureReason, updateState.errorKind),
      });
    } else if (decision.action === 'wait-metered') {
      setUpdatePhase('wait-metered', { progress: null });
    } else {
      setUpdatePhase('available', { progress: null });
    }

    if (automatic && !prefs.autoCheck) {
      // The user turned automatic checks off: keep the banner for the
      // already-known update, but do not notify or download on our own.
      if (['available', 'wait-metered'].includes(updateState.phase)) {
        setUpdatePhase('available', { progress: null });
      }
      return decision;
    }
    if (decision.notify && isNative()) {
      try {
        await GerehUpdater.showUpdateNotification({
          version: asset.version,
          state: decision.download ? 'downloading' : 'available',
        });
        store.setSetting('updateLastNotifiedVersion', asset.version);
        store.setSetting('updateLastNotifiedAt', Date.now());
      } catch {
        // Denied notification permission must never break the banner flow.
      }
    }
    if (decision.download && isNative()) {
      await startUpdateDownload(asset, { explicit: false });
    } else if (decision.download) {
      // Web/PWA has no DownloadManager: show the banner and let the user
      // tap download instead of navigating away automatically.
      setUpdatePhase('available', { progress: null });
    }
    return decision;
  }

  async function checkForUpdates({ force = false } = {}) {
    if (!UPDATER_ENABLED || updateCheckInFlight) return;
    const prefs = updatePrefs();
    if (!shouldCheckNow({
      now: Date.now(),
      lastCheckAt: store.getSetting('updateLastCheckAt', 0),
      lastFailureAt: store.getSetting('updateLastCheckFailureAt', 0),
      enabled: prefs.autoCheck,
      force,
    })) return;
    updateCheckInFlight = true;
    try {
      const release = await fetchLatestAndroidRelease();
      const asset = findLatestAndroidAsset(release);
      // Only a completed check earns the six-hour throttle; failures use
      // their own short backoff below.
      store.setSetting('updateLastCheckAt', Date.now());
      store.setSetting('updateLastCheckFailureAt', 0);
      renderUpdateDiagnostics();
      if (compareVersions(VERSION, asset.version) >= 0) {
        persistKnownUpdate(null);
        if (isNative()) {
          try { await GerehUpdater.clearPendingDownload({ removeFile: false }); } catch { /* noop */ }
          try { await GerehUpdater.clearUpdateNotifications(); } catch { /* noop */ }
        }
        setUpdatePhase('idle', { asset: null, notes: '', progress: null, downloadId: null });
        return;
      }
      await applyUpdateDecision(asset, releaseNotesExcerpt(release));
    } catch {
      // Automatic checks are silent: offline or a GitHub hiccup must never
      // interrupt the game. Record only the failure time so a retry is
      // allowed after the short failure backoff, not six hours later.
      store.setSetting('updateLastCheckFailureAt', Date.now());
    } finally {
      updateCheckInFlight = false;
    }
  }

  async function startUpdateDownload(asset, { explicit = false } = {}) {
    if (!asset) return;
    if (!isNative()) {
      window.location.assign(asset.url);
      return;
    }
    try {
      const started = await GerehUpdater.downloadApk({
        url: asset.url,
        fileName: asset.name,
        checksumUrl: asset.checksumUrl,
        allowMetered: explicit || updatePrefs().allowMetered,
        explicitUserAction: explicit,
      });
      setUpdatePhase('downloading', {
        asset, downloadId: started.downloadId, progress: null,
        errorMessage: null, errorKind: null, failureReason: null,
      });
      return { downloadId: started.downloadId, poll: pollUpdateDownload(started.downloadId, asset) };
    } catch {
      setUpdatePhase('failed', {
        asset, progress: null,
        errorKind: 'download-start',
        errorMessage: t('about.updateDownloadPermanentFailed'),
      });
      return null;
    }
  }

  function pollUpdateDownload(downloadId, asset) {
    if (updatePollPromise && updatePollDownloadId === downloadId) return updatePollPromise;
    updatePollDownloadId = downloadId;
    updatePollPromise = pollUpdateDownloadLoop(downloadId, asset).finally(() => {
      if (updatePollDownloadId === downloadId) {
        updatePollPromise = null;
        updatePollDownloadId = null;
      }
    });
    return updatePollPromise;
  }

  async function handlePolledDownloadFailure(downloadId, asset, progress) {
    const reason = progress?.reason ?? null;
    let outcome = null;
    try {
      outcome = await GerehUpdater.handleDownloadFailure({ downloadId, reason });
    } catch {
      // Older native builds / stubs: classify locally with the same policy.
      const decision = decideDownloadRetry({ reason, attempt: 0 });
      outcome = {
        retryScheduled: false,
        transient: decision.transient,
        exhausted: decision.exhausted,
        kind: decision.kind,
      };
    }
    if (outcome?.retryScheduled) {
      setUpdatePhase('retry-waiting', {
        asset,
        progress: null,
        downloadId: null,
        errorKind: outcome.kind || classifyDownloadFailure(reason).kind,
        failureReason: reason,
        errorMessage: t('about.updateRetryWaiting'),
      });
      return 'retry-waiting';
    }
    const kind = outcome?.kind || classifyDownloadFailure(reason).kind;
    setUpdatePhase('failed', {
      asset,
      progress: null,
      downloadId: null,
      errorKind: kind,
      failureReason: reason,
      errorMessage: downloadFailureMessage(reason, kind),
    });
    return 'failed';
  }

  async function pollUpdateDownloadLoop(downloadId, asset) {
    const token = ++updatePollToken;
    let statusErrors = 0;
    // 30 minutes of one-second polls. DownloadManager itself pauses and
    // resumes across network cuts, so a paused/waiting status is never a
    // failure; at the cap we re-check once and leave an accurate state
    // that reopening About/banner or resuming the app re-attaches to.
    for (let attempt = 0; attempt <= 1800; attempt++) {
      if (token !== updatePollToken) return updateState.phase;
      let progress;
      try {
        progress = await GerehUpdater.getDownloadStatus({ downloadId });
        statusErrors = 0;
      } catch {
        statusErrors += 1;
        if (statusErrors < 3 && attempt < 1800) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          continue;
        }
        if (token === updatePollToken) {
          setUpdatePhase('failed', {
            asset,
            progress: null,
            errorKind: 'status-unavailable',
            errorMessage: t('about.updateNetworkFailed'),
          });
        }
        return 'failed';
      }
      if (token !== updatePollToken) return updateState.phase;
      if (progress.status === 'failed') {
        return handlePolledDownloadFailure(downloadId, asset, progress);
      }
      if (progress.status === 'successful') {
        setUpdatePhase('verifying', { asset, progress, downloadId });
        let outcome = 'transient';
        try {
          const verification = await GerehUpdater.verifyDownloadedSha256({
            downloadId,
            checksumUrl: asset.checksumUrl,
            apkFileName: asset.name,
          });
          outcome = normalizeVerificationOutcome(verification);
        } catch {
          // A plugin/network error while fetching the checksum is not a
          // checksum mismatch: keep the file and offer re-verification.
          outcome = 'transient';
        }
        if (token !== updatePollToken) return updateState.phase;
        if (outcome === 'mismatch') {
          setUpdatePhase('failed', {
            asset, progress: null, downloadId: null,
            errorKind: 'mismatch',
            errorMessage: t('about.updateIntegrityFailed'),
          });
          return 'failed';
        }
        if (outcome === 'transient') {
          setUpdatePhase('verify-pending', {
            asset, progress, downloadId,
            errorKind: 'verify-transient',
            errorMessage: t('about.updateChecksumNetworkFailed'),
          });
          return 'verify-pending';
        }
        setUpdatePhase('ready', {
          asset, progress: null, downloadId,
          errorMessage: null, errorKind: null, failureReason: null,
        });
        try {
          await GerehUpdater.showUpdateNotification({ version: asset.version, state: 'ready' });
        } catch { /* notification is optional */ }
        return 'ready';
      }
      downloadSpeedBps = progress.status === 'paused'
        ? null
        : downloadSpeedTracker.sample(progress.downloadedBytes, Date.now());
      setUpdatePhase(progress.status === 'paused' ? 'paused' : 'downloading', {
        asset,
        progress,
        downloadId,
      });
      if (attempt === 1800) {
        // Cap reached with the download still pending/running/paused:
        // the phase above already reflects the final re-check, and
        // reopening About or resuming the app resumes polling.
        return updateState.phase;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    return updateState.phase;
  }

  async function installUpdate() {
    const asset = updateState.asset || knownUpdate();
    if (!asset) return;
    if (!isNative()) {
      window.location.assign(asset.url);
      return;
    }
    try {
      let downloadId = updateState.downloadId;
      if (!downloadId) {
        const pending = await GerehUpdater.getPendingDownload();
        downloadId = pending.downloadId || null;
      }
      if (!downloadId) {
        await startUpdateDownload(asset, { explicit: true });
        return;
      }
      const permission = await GerehUpdater.canInstallPackages();
      if (!permission.allowed) {
        pendingUpdaterPermissionResume = { kind: 'banner' };
        await GerehUpdater.openInstallSettings();
        return;
      }
      const install = await GerehUpdater.installDownloaded({ downloadId });
      if (install.permissionRequired) {
        pendingUpdaterPermissionResume = { kind: 'banner' };
        await GerehUpdater.openInstallSettings();
      }
    } catch {
      setUpdatePhase('failed', {
        asset, progress: null,
        errorKind: 'install',
        errorMessage: t('about.updateFailed'),
      });
    }
  }

  function snoozeUpdate() {
    const asset = updateState.asset;
    if (!asset) return;
    store.setSetting('updateSnoozedVersion', asset.version);
    store.setSetting('updateSnoozedUntil', Date.now() + UPDATE_SNOOZE_MS);
    setUpdatePhase('snoozed');
    syncNativeUpdatePrefs();
    if (isNative()) {
      GerehUpdater.clearUpdateNotifications().catch(() => {});
    }
  }

  async function handlePendingUpdateAction() {
    if (!isNative()) return;
    let pending;
    try {
      pending = await GerehUpdater.consumePendingUpdateAction();
    } catch {
      return;
    }
    if (!pending?.action) return;
    setMenuTab('home');
    renderMenu();
    showScreen('menu');
    // A notification tap is an explicit user action: it overrides snooze.
    store.setSetting('updateSnoozedVersion', null);
    store.setSetting('updateSnoozedUntil', 0);
    syncNativeUpdatePrefs();
    const asset = updateState.asset || knownUpdate();
    if (pending.action === 'install' && asset) {
      updateState.asset = asset;
      const state = await nativeDownloadStateFor(asset);
      if (state === 'ready') {
        setUpdatePhase('ready', { asset });
        await installUpdate();
        return;
      }
    }
    if (pending.action === 'download' && asset) {
      updateState.asset = asset;
      const state = await nativeDownloadStateFor(asset);
      if (state === 'verify-pending' && updateState.downloadId) {
        // The APK is already on disk; only re-verify it.
        setUpdatePhase('verify-pending', {
          asset,
          errorKind: 'verify-transient',
          errorMessage: t('about.updateChecksumNetworkFailed'),
        });
        const phase = await pollUpdateDownload(updateState.downloadId, asset);
        if (phase === 'ready') await installUpdate();
        return;
      }
      if (state === 'ready') {
        setUpdatePhase('ready', { asset });
        await installUpdate();
        return;
      }
      setUpdatePhase('available', { asset, notes: asset.notes || updateState.notes });
      await startUpdateDownload(asset, { explicit: true });
      return;
    }
    if (asset) {
      await applyUpdateDecision(asset, asset.notes || updateState.notes);
    } else {
      await checkForUpdates({ force: true });
    }
  }

  async function onAppResume() {
    await refreshNotificationPermission();
    await handlePendingUpdateAction();
    if (pendingUpdaterPermissionResume && isNative()) {
      try {
        const permission = await GerehUpdater.canInstallPackages();
        if (permission.allowed) {
          const pending = pendingUpdaterPermissionResume;
          pendingUpdaterPermissionResume = null;
          if (pending.kind === 'banner') await installUpdate();
          else await updateApplication(pending.button, pending.status);
          return;
        }
      } catch { /* keep waiting for the permission */ }
    }
    const asset = updateState.asset || knownUpdate();
    if (asset && updateState.phase === 'wait-metered' && updatePrefs().autoDownload) {
      await applyUpdateDecision(asset, asset.notes || updateState.notes, { automatic: true });
    } else if (asset && ['downloading', 'paused', 'verify-pending'].includes(updateState.phase)
        && updateState.downloadId) {
      pollUpdateDownload(updateState.downloadId, asset);
    } else if (asset && updateState.phase === 'retry-waiting') {
      // A scheduled automatic retry may have produced a new download.
      await applyUpdateDecision(asset, asset.notes || updateState.notes, { automatic: true });
    }
    refreshNativeUpdateDiagnostics();
    renderUpdateBanner();
    checkForUpdates();
  }

  async function initUpdates() {
    if (!UPDATER_ENABLED) { renderUpdateBanner(); return; }
    await syncNativeUpdatePrefs();
    await refreshNotificationPermission();
    await refreshNativeUpdateDiagnostics();
    const known = knownUpdate();
    if (known) {
      updateState.asset = known;
      updateState.notes = known.notes || '';
      await applyUpdateDecision(known, known.notes || '', { automatic: true });
    }
    await handlePendingUpdateAction();
    checkForUpdates();
  }

  function openWhatsNew(entry) {
    const items = entry.itemKeys.map((key) => `<li>${t(key)}</li>`).join('');
    openModal(`
      <div class="modal__about-mark" aria-hidden="true">✺</div>
      <h3>${t('whatsnew.title')}</h3>
      <p>${t('whatsnew.version', { version: i18n.num(entry.version) })}</p>
      <ul class="whatsnew-list">${items}</ul>
      <div class="modal__actions">
        <button class="btn btn--primary" type="button" data-close>${t('whatsnew.close')}</button>
      </div>
    `);
  }

  function maybeShowWhatsNew() {
    const totals = store.totals(LEVELS.length);
    const hasExistingData = store.getSetting('tutorialDone', false) || totals.done > 0;
    const lastSeenVersion = store.getSetting('lastSeenVersion', null);
    if (!hasExistingData && !lastSeenVersion) {
      // Fresh install: the tutorial owns the first run.
      store.setSetting('lastSeenVersion', VERSION);
      return;
    }
    const menuActive = document.querySelector('[data-screen="menu"]')?.classList.contains('is-active');
    if (!menuActive) return;
    const entry = selectWhatsNew({ lastSeenVersion, currentVersion: VERSION, hasExistingData });
    if (entry) {
      store.setSetting('lastSeenVersion', VERSION);
      openWhatsNew(entry);
    } else if (lastSeenVersion !== VERSION) {
      store.setSetting('lastSeenVersion', VERSION);
    }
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
    modalBody.querySelector('[data-act="open-help"]')?.addEventListener('click', openHelp);
    modalBody.querySelector('[data-act="open-about"]')?.addEventListener('click', openAbout);
    modalBody.querySelector('[data-act="replay-tutorial"]')?.addEventListener('click', () => {
      closeModal();
      startTutorial(0);
    });
  }

  async function updateApplication(button, status) {
    // Attach to an in-flight or finished download instead of starting over:
    // the About progress bar and the Home banner share one state machine.
    if (['downloading', 'paused', 'verifying', 'verify-pending'].includes(updateState.phase)
        && updateState.asset && updateState.downloadId) {
      renderAboutUpdate();
      // An explicit tap must win over a download queued for Wi-Fi while
      // the user is on mobile data: re-enqueue allowing metered instead
      // of polling a queue entry that will not move until Wi-Fi returns.
      if (updateState.phase === 'paused' && isQueuedForWifi(updateState.progress)) {
        const handle = await startUpdateDownload(updateState.asset, { explicit: true });
        if (handle && await handle.poll === 'ready') await installUpdate();
        renderAboutUpdate();
        return;
      }
      const phase = await pollUpdateDownload(updateState.downloadId, updateState.asset);
      if (phase === 'ready') await installUpdate();
      renderAboutUpdate();
      return;
    }
    if (updateState.phase === 'ready' && updateState.asset) {
      await installUpdate();
      renderAboutUpdate();
      return;
    }
    if (button.disabled) return;
    setUpdatePhase('checking', { errorMessage: null, errorKind: null });
    try {
      const release = await fetchLatestAndroidRelease();
      const asset = findLatestAndroidAsset(release);
      store.setSetting('updateLastCheckAt', Date.now());
      store.setSetting('updateLastCheckFailureAt', 0);
      if (compareVersions(VERSION, asset.version) >= 0) {
        persistKnownUpdate(null);
        if (isNative()) await GerehUpdater.clearPendingDownload({ removeFile: false });
        pendingUpdaterPermissionResume = null;
        setUpdatePhase('current', { asset: null, notes: '', progress: null, downloadId: null });
        return;
      }
      persistKnownUpdate(asset, releaseNotesExcerpt(release));
      updateState.asset = asset;
      updateState.notes = releaseNotesExcerpt(release);
      if (!isNative()) {
        setUpdatePhase('available', { asset, progress: null });
        window.location.assign(asset.url);
        return;
      }

      const permission = await GerehUpdater.canInstallPackages();
      if (!permission.allowed) {
        pendingUpdaterPermissionResume = { button, status };
        setUpdatePhase('available', { asset, progress: null });
        await GerehUpdater.openInstallSettings();
        status.textContent = t('about.updatePermission');
        return;
      }
      pendingUpdaterPermissionResume = null;

      // Reuse a pending download for this exact version when one exists
      // (auto-download or an earlier tap); start a fresh one otherwise.
      const downloadState = await nativeDownloadStateFor(asset);
      if (downloadState === 'ready') {
        setUpdatePhase('ready', { asset, progress: null });
        await installUpdate();
        return;
      }
      let handle = null;
      if (downloadState === 'paused' && isQueuedForWifi(updateState.progress)) {
        // Same explicit-tap override as above for a Wi-Fi-queued download.
        handle = await startUpdateDownload(asset, { explicit: true });
      } else if (['downloading', 'paused', 'verifying', 'verify-pending'].includes(downloadState)
          && updateState.downloadId) {
        // Includes verify-pending: re-verify the kept file, never
        // download it again for a checksum network error.
        setUpdatePhase(
          downloadState === 'paused' ? 'paused'
            : downloadState === 'verify-pending' ? 'verify-pending' : 'downloading',
          { asset });
        handle = { poll: pollUpdateDownload(updateState.downloadId, asset) };
      } else {
        handle = await startUpdateDownload(asset, { explicit: true });
      }
      if (!handle) return;
      const phase = await handle.poll;
      if (phase === 'ready') {
        setUpdatePhase('installing', { asset, progress: null });
        await installUpdate();
        if (updateState.phase === 'installing') setUpdatePhase('ready', { asset, progress: null });
      }
    } catch (error) {
      store.setSetting('updateLastCheckFailureAt', Date.now());
      setUpdatePhase('failed', {
        asset: updateState.asset,
        progress: null,
        errorKind: isTransientReleaseCheckError(error) ? 'check-network' : 'check',
        errorMessage: isTransientReleaseCheckError(error)
          ? t('about.updateNetworkFailed')
          : t('about.updateFailed'),
      });
    } finally {
      renderAboutUpdate();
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
      ${UPDATER_ENABLED ? `<div class="about-update">
        <button class="btn btn--primary" id="about-update" type="button">${t('about.update')}</button>
        <div class="about-update__progress-row">
          <div class="update-banner__progress about-update__progress" id="about-update-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" hidden>
            <span class="update-banner__progress-fill" id="about-update-progress-fill"></span>
          </div>
          <span class="update-banner__percent" id="about-update-percent" aria-hidden="true"></span>
        </div>
        <p class="update-banner__sizes" id="about-update-sizes" hidden></p>
        <p id="about-update-status" class="about-update__status" role="status" aria-live="polite"></p>
        <p id="about-update-diagnostics" class="about-update__diagnostics"></p>
      </div>` : ''}
      <div class="modal__actions"><button class="btn" data-close>${t('settings.close')}</button></div>
    `);
    const updateButton = el('about-update');
    const updateStatus = el('about-update-status');
    updateButton?.addEventListener('click', () => updateApplication(updateButton, updateStatus));
    renderAboutUpdate();
    refreshNativeUpdateDiagnostics();
    if (isNative() && updateState.asset && updateState.downloadId
        && ['downloading', 'paused', 'verifying', 'verify-pending'].includes(updateState.phase)) {
      pollUpdateDownload(updateState.downloadId, updateState.asset);
    }
    if (isNative() && !updaterPermissionListenerRegistered) {
      updaterPermissionListenerRegistered = true;
      App.addListener('appStateChange', async ({ isActive }) => {
        if (!isActive || !pendingUpdaterPermissionResume) return;
        const permission = await GerehUpdater.canInstallPackages();
        if (!permission.allowed) return;
        const pending = pendingUpdaterPermissionResume;
        pendingUpdaterPermissionResume = null;
        await updateApplication(pending.button, pending.status);
      });
    }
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
    const reducedMotionPref = effectiveReducedMotion();
    const updateCheckPref = store.getSetting('autoUpdateCheck', true);
    const updateDownloadPref = store.getSetting('autoDownloadUpdate', true);
    const updateMeteredPref = store.getSetting('updateOnMetered', false);
    const restorePoint = store.restorePointInfo();
    const restorePointDate = restorePoint
      ? new Intl.DateTimeFormat(i18n.lang === 'fa' ? 'fa-IR' : 'en-US', {
          dateStyle: 'medium', timeStyle: 'short',
        }).format(new Date(restorePoint.savedAt))
      : '';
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
        <span>${t('settings.reducedMotion')}</span>
        <div class="segmented" data-seg="reducedMotion">
          <button data-val="on" class="${reducedMotionPref ? 'is-active' : ''}">${t('settings.on')}</button>
          <button data-val="off" class="${reducedMotionPref ? '' : 'is-active'}">${t('settings.off')}</button>
        </div>
      </div>
      ${UPDATER_ENABLED ? `
      <div class="settings-row">
        <span>${t('settings.updateCheck')}</span>
        <div class="segmented" data-seg="updateCheck">
          <button data-val="on" class="${updateCheckPref ? 'is-active' : ''}">${t('settings.on')}</button>
          <button data-val="off" class="${updateCheckPref ? '' : 'is-active'}">${t('settings.off')}</button>
        </div>
      </div>
      <div class="settings-row">
        <span>${t('settings.updateDownload')}</span>
        <div class="segmented" data-seg="updateDownload">
          <button data-val="on" class="${updateDownloadPref ? 'is-active' : ''}">${t('settings.on')}</button>
          <button data-val="off" class="${updateDownloadPref ? '' : 'is-active'}">${t('settings.off')}</button>
        </div>
      </div>
      <div class="settings-row">
        <span>${t('settings.updateMetered')}</span>
        <div class="segmented" data-seg="updateMetered">
          <button data-val="on" class="${updateMeteredPref ? 'is-active' : ''}">${t('settings.on')}</button>
          <button data-val="off" class="${updateMeteredPref ? '' : 'is-active'}">${t('settings.off')}</button>
        </div>
      </div>
      ${isNative() ? `
      <div class="settings-row">
        <span>${t('settings.updateNotifications')}</span>
        <button class="btn btn--ghost" data-act="update-notifications" style="flex:0;min-width:0;padding:8px 14px">${notificationPermission.granted ? t('settings.updateNotificationsOn') : t('settings.updateNotificationsOff')}</button>
      </div>` : ''}
      ` : ''}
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
      <div class="settings-row settings-row--backup">
        <span>${t('settings.restorePoint')}
          <span class="settings-row__hint">${restorePoint ? t('settings.restorePointSaved', { date: restorePointDate }) : t('settings.restorePointNone')}</span>
        </span>
        <div class="settings-row__actions">
          <button class="btn btn--ghost" data-act="restore-point" ${restorePoint ? '' : 'disabled'}>${t('settings.restorePointRestore')}</button>
        </div>
      </div>
      <div class="settings-row">
        <span>${t('action.help')}</span>
        <button class="btn btn--ghost" data-act="open-help" style="flex:0;min-width:0;padding:8px 14px">${t('action.help')}</button>
      </div>
      <div class="settings-row">
        <span>${t('action.about')}</span>
        <button class="btn btn--ghost" data-act="open-about" style="flex:0;min-width:0;padding:8px 14px">${t('action.about')}</button>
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
          } else if (kind === 'updateCheck') {
            store.setSetting('autoUpdateCheck', value === 'on');
            syncNativeUpdatePrefs();
            if (value === 'on') checkForUpdates({ force: true });
          } else if (kind === 'updateDownload') {
            store.setSetting('autoDownloadUpdate', value === 'on');
            syncNativeUpdatePrefs();
            const known = updateState.asset || knownUpdate();
            if (value === 'on' && known && ['available', 'wait-metered'].includes(updateState.phase)) {
              applyUpdateDecision(known, known.notes || updateState.notes);
            }
          } else if (kind === 'updateMetered') {
            store.setSetting('updateOnMetered', value === 'on');
            syncNativeUpdatePrefs();
            const known = updateState.asset || knownUpdate();
            if (value === 'on' && known && updateState.phase === 'wait-metered') {
              applyUpdateDecision(known, known.notes || updateState.notes);
            }
          } else if (kind === 'reducedMotion') {
            store.setSetting('reducedMotion', value === 'on');
            shamsaStudio?.setReducedMotion(value === 'on');
            knotworkView?.setData({
              unlockedIds: store.knotworkUnlocks().unlockedIds,
              prefs: { ...store.knotworkState(), reducedMotion: value === 'on' },
            });
          }
        });
      });
    });

    modalBody.querySelector('[data-act="open-help"]')?.addEventListener('click', openHelp);
    modalBody.querySelector('[data-act="open-about"]')?.addEventListener('click', openAbout);
    modalBody.querySelector('[data-act="replay-tutorial"]')?.addEventListener('click', () => {
      closeModal();
      startTutorial(0);
    });

    modalBody.querySelector('[data-act="update-notifications"]')?.addEventListener('click', async (event) => {
      try {
        notificationPermission = await GerehUpdater.requestNotificationPermission();
      } catch {
        await refreshNotificationPermission();
      }
      event.currentTarget.textContent = notificationPermission.granted
        ? t('settings.updateNotificationsOn')
        : t('settings.updateNotificationsOff');
      renderUpdateBanner();
    });
    modalBody.querySelector('[data-act="restore-point"]')?.addEventListener('click', (event) => {
      const button = event.currentTarget;
      if (button.dataset.confirming !== 'true') {
        button.dataset.confirming = 'true';
        button.textContent = t('settings.restorePointYes');
        button.title = t('settings.restorePointConfirm');
        return;
      }
      if (store.restoreRestorePoint()) {
        i18n.setLang(store.getSetting('lang', 'fa'));
        applyTheme();
        updateSoundIcon();
        shamsaStudio?.setReducedMotion(effectiveReducedMotion());
        renderMenu();
        renderLevels(currentChapter);
        renderMirrorLevels(currentMirrorVariant);
        syncNativeUpdatePrefs();
        toastMessage('toast.restorePointRestored');
        closeModal();
      } else {
        toastMessage('toast.restorePointFailed');
      }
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
  }

  function updateSoundIcon() {
    // Sound lives in Settings now; kept as a no-op hook for callers that
    // refresh chrome after language/backup changes.
  }

  el('btn-home').addEventListener('click', () => {
    setMenuTab('home');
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
    if (document.querySelector('[data-screen="knotwork"]')?.classList.contains('is-active')) {
      renderKnotworkMeta();
      renderKnotworkPanel();
    }
    if (document.querySelector('[data-screen="workshop"]')?.classList.contains('is-active')) {
      renderWorkshop();
    }
    if (document.querySelector('[data-screen="daily-hub"]')?.classList.contains('is-active')) {
      renderDailyHub();
    }
    updateSoundIcon();
  });
  el('backup-file').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      toastMessage('toast.backupTooLarge');
      return;
    }
    try {
      const backup = parseBackupJson(await file.text(), MAX_BACKUP_BYTES);
      if (!backup) throw new Error('invalid backup');
      // Safety snapshot: importing must never be able to lose the progress
      // that was on the device before the import.
      store.saveRestorePoint();
      if (!store.importData(backup)) throw new Error('invalid backup');
      i18n.setLang(store.getSetting('lang', 'fa'));
      applyTheme();
      updateSoundIcon();
      shamsaStudio?.setReducedMotion(effectiveReducedMotion());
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
    } else if (action === 'bridge') {
      renderBridgeLevels();
      showScreen('bridge');
    } else if (action === 'daily') {
      showScreen('daily-hub');
    } else if (action === 'knotwork') {
      showScreen('knotwork');
    } else if (action === 'workshop') {
      showScreen('workshop');
    } else if (action === 'live') {
      openLiveModal();
    } else if (action === 'sandbox') {
      startSandbox();
    } else if (action === 'achievements') {
      openAchievements(trigger.dataset.achievementsTab || activeAchTab);
    } else if (action === 'settings') {
      openSettings();
    } else if (action === 'gallery') {
      openGallery();
    } else if (action === 'shamsa') {
      showScreen('shamsa');
    } else if (action === 'back-to-menu') {
      renderMenu();
      showScreen('menu');
    } else if (action === 'back-to-levels') {
      exitGameScreen();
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

  function exitGameScreen() {
    return navigateBackFromGame(mode, {
      openProfile: () => {
        setMenuTab('me');
        renderMenu();
        showScreen('menu');
        openProfile();
      },
      openMirror: () => {
        renderMirrorLevels(currentMirrorVariant);
        showScreen('mirror');
      },
      openBridge: () => {
        renderBridgeLevels();
        showScreen('bridge');
      },
      openDailyHub: () => {
        showScreen('daily-hub');
      },
      openMenu: () => {
        renderMenu();
        showScreen('menu');
      },
      openLevels: () => {
        renderLevels();
        showScreen('levels');
      },
    });
  }

  function handleBack() {
    if (!modal.hidden) {
      closeModal();
      return true;
    }
    if (document.querySelector('[data-screen="game"]').classList.contains('is-active')) {
      exitGameScreen();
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
    if (document.querySelector('[data-screen="knotwork"]')?.classList.contains('is-active')) {
      renderMenu();
      showScreen('menu');
      return true;
    }
    if (document.querySelector('[data-screen="workshop"]')?.classList.contains('is-active')) {
      renderMenu();
      showScreen('menu');
      return true;
    }
    if (document.querySelector('[data-screen="daily-hub"]')?.classList.contains('is-active')) {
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
    if (knotworkView && document.querySelector('[data-screen="knotwork"]')?.classList.contains('is-active')) {
      knotworkView.resize();
    }
  });

  const shiftDailyCalendar = (delta) => {
    const current = calendarMonthOfKey(dailyCalAnchorKey, i18n.lang);
    const next = shiftMonth(current.year, current.month, delta);
    dailyCalAnchorKey = firstKeyOfCalendarMonth(next.year, next.month, i18n.lang);
    renderDailyHub();
  };
  el('daily-prev-month')?.addEventListener('click', () => shiftDailyCalendar(-1));
  el('daily-next-month')?.addEventListener('click', () => shiftDailyCalendar(1));

  const cancelActiveDrags = () => {
    stopDrag();
    activeTutorialPointerId = null;
    tutorialDragging = false;
    tutorialLastCell = -1;
    if (tutorialState) endStroke(tutorialState);
  };

  window.addEventListener('blur', cancelActiveDrags);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) onAppResume();
    if (!document.hidden && activeKnowledgeQuestion) updateKnowledgeTimer();
    const gameActive = document.querySelector('[data-screen="game"]').classList.contains('is-active');
    if (document.hidden) {
      cancelActiveDrags();
      if (startedAt && !won) {
        elapsed = performance.now() - startedAt;
        startedAt = 0;
        updateHud();
      }
    } else if (!document.hidden && gameActive && elapsed > 0 && !startedAt && !won) {
      startedAt = performance.now() - elapsed;
    }
  });

  el('update-banner-primary')?.addEventListener('click', async () => {
    const asset = updateState.asset || knownUpdate();
    if (!asset) return;
    if (updateState.phase === 'ready') {
      installUpdate();
    } else if (['paused', 'verify-pending'].includes(updateState.phase)
        && updateState.downloadId) {
      // Resume polling / re-verify the kept file instead of downloading
      // the same APK again.
      const phase = await pollUpdateDownload(updateState.downloadId, asset);
      if (phase === 'ready') installUpdate();
    } else {
      startUpdateDownload(asset, { explicit: true });
    }
  });
  el('update-banner-later')?.addEventListener('click', snoozeUpdate);
  el('update-banner-notifications')?.addEventListener('click', async () => {
    try {
      notificationPermission = await GerehUpdater.requestNotificationPermission();
    } catch {
      await refreshNotificationPermission();
    }
    renderUpdateBanner();
    if (notificationPermission.granted && updateState.asset) {
      try {
        await GerehUpdater.showUpdateNotification({
          version: updateState.asset.version,
          state: updateState.phase === 'ready' ? 'ready' : 'available',
        });
      } catch { /* notification is optional */ }
    }
  });
  if (isNative() && !updaterPermissionListenerRegistered) {
    updaterPermissionListenerRegistered = true;
    App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) onAppResume();
    });
  }

  /* ── boot ────────────────────────────────────────── */
  applyTheme();
  updateSoundIcon();
  el('app-version').textContent = 'v' + VERSION;
  i18n.apply();
  initMenuTabs();
  renderMenu();
  renderLevels(1);
  renderMirrorLevels('full');
  if (tutorialCanvas && !store.getSetting('tutorialDone', false)) {
    startTutorial(0);
  } else {
    showScreen('menu');
  }
  maybeShowWhatsNew();
  initUpdates();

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
    startBridgeLevel,
    renderBridgeLevels,
    startTutorial,
    startDaily,
    startDailyForDate,
    openLiveModal,
    openAchievements,
    renderLevels,
    renderMirrorLevels,
    renderDailyHub,
    handleBack,
  };
}

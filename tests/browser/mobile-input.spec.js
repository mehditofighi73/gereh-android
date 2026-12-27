import { test, expect } from '@playwright/test';
import { VERSION } from '../../src/version.js';
import { BRIDGE_LEVELS } from '../../src/data/bridge-levels.js';

// About/Help/theme/sound live in Settings since v2.7.0 (header keeps
// only language + settings); reach About in two taps.
async function openAbout(page) {
  await page.locator('#btn-settings').click();
  await page.locator('[data-act="open-about"]').click();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__audioStarts = [];
    class FakeParam {
      value = 0;
      setValueAtTime() {}
      exponentialRampToValueAtTime() {}
    }
    class FakeNode {
      gain = new FakeParam();
      frequency = new FakeParam();
      connect() {}
      start() { window.__audioStarts.push(this.frequency.value); }
      stop() {}
    }
    class FakeAudioContext {
      state = 'running';
      currentTime = 0;
      destination = {};
      resume() { return Promise.resolve(); }
      createGain() { return new FakeNode(); }
      createOscillator() { return new FakeNode(); }
      createBiquadFilter() { return new FakeNode(); }
    }
    window.AudioContext = FakeAudioContext;
  });
});

async function touchDrag(page, from, to) {
  const points = await page.evaluate(({ from, to }) => {
    const app = window.__gereh;
    const rect = document.getElementById('board').getBoundingClientRect();
    const a = app.renderer.centerOf(from);
    const b = app.renderer.centerOf(to);
    return {
      from: { x: rect.left + a[0], y: rect.top + a[1] },
      to: { x: rect.left + b[0], y: rect.top + b[1] },
    };
  }, { from, to });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: points.from.x, y: points.from.y }],
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: points.to.x, y: points.to.y }],
  });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

async function touchSequence(page, cells) {
  const points = await page.evaluate((cells) => {
    const app = window.__gereh;
    const rect = document.getElementById('board').getBoundingClientRect();
    return cells.map((cell) => {
      const [x, y] = app.renderer.centerOf(cell);
      return { x: rect.left + x, y: rect.top + y };
    });
  }, cells);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [points[0]],
  });
  for (const point of points.slice(1)) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [point],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}


async function installNativeUpdaterStub(page, { state, statuses, verifyOutcomes = [], handleOutcome = {} }) {
  const [major, minor, patch] = VERSION.split('.').map(Number);
  const version = `${major}.${minor}.${patch + 1}`;
  const tag = `v${version}`;
  const asset = {
    tag,
    version,
    name: `gereh-${tag}-android.apk`,
    url: `https://github.com/mehditofighi73/gereh-android/releases/download/${tag}/gereh-${tag}-android.apk`,
    checksumName: `gereh-${tag}-android-apk.sha256`,
    checksumUrl: `https://github.com/mehditofighi73/gereh-android/releases/download/${tag}/gereh-${tag}-android-apk.sha256`,
    notes: '',
  };
  await page.route(
    'https://api.github.com/repos/mehditofighi73/gereh-android/releases/latest',
    (route) => route.abort(),
  );
  await page.addInitScript(({ asset, state, statuses, verifyOutcomes, handleOutcome, currentVersion }) => {
    localStorage.setItem('gereh.v1', JSON.stringify({
      settings: {
        lang: 'fa',
        tutorialDone: true,
        lastSeenVersion: currentVersion,
        updateKnown: asset,
        updateLastCheckAt: Date.now(),
      },
      progress: { levels: {}, daily: {} },
    }));
    window.__updaterCalls = { downloadApk: 0, verify: 0, handleFailure: 0, install: 0 };
    let statusIndex = 0;
    let verifyIndex = 0;
    const promiseMethods = [
      'syncUpdatePreferences', 'scheduleUpdateChecks', 'cancelUpdateChecks',
      'getNotificationPermission', 'requestNotificationPermission',
      'getNetworkStatus', 'showUpdateNotification', 'clearUpdateNotifications',
      'consumePendingUpdateAction', 'getUpdateState', 'downloadApk',
      'getPendingDownload', 'clearPendingDownload', 'getDownloadStatus',
      'verifyDownloadedSha256', 'handleDownloadFailure', 'canInstallPackages',
      'openInstallSettings', 'installDownloaded',
    ].map((name) => ({ name, rtype: 'promise' }));
    window.androidBridge = {};
    window.Capacitor = {
      PluginHeaders: [
        { name: 'GerehUpdater', methods: promiseMethods },
        { name: 'App', methods: [{ name: 'addListener', rtype: 'callback' }] },
        { name: 'StatusBar', methods: [{ name: 'setStyle', rtype: 'promise' }] },
        { name: 'SplashScreen', methods: [{ name: 'hide', rtype: 'promise' }] },
      ],
      nativeCallback: () => 'listener-id',
      nativePromise: async (plugin, method) => {
        if (plugin !== 'GerehUpdater') return {};
        switch (method) {
          case 'getNotificationPermission': return { required: true, granted: true };
          case 'requestNotificationPermission': return { granted: true };
          case 'getNetworkStatus': return { connected: true, metered: false };
          case 'consumePendingUpdateAction': return {};
          case 'getUpdateState': return state;
          case 'getDownloadStatus':
            return statuses[Math.min(statusIndex++, statuses.length - 1)];
          case 'verifyDownloadedSha256':
            window.__updaterCalls.verify += 1;
            return verifyOutcomes[Math.min(verifyIndex++, verifyOutcomes.length - 1)];
          case 'downloadApk':
            window.__updaterCalls.downloadApk += 1;
            return { downloadId: 42 };
          case 'handleDownloadFailure':
            window.__updaterCalls.handleFailure += 1;
            return handleOutcome;
          case 'canInstallPackages': return { allowed: true };
          case 'getPendingDownload':
            return {
              downloadId: 42,
              fileName: asset.name,
              version: asset.version,
              checksumUrl: asset.checksumUrl,
              state: state.state,
            };
          case 'installDownloaded':
            window.__updaterCalls.install += 1;
            return { openedInstaller: true };
          default: return {};
        }
      },
    };
  }, { asset, state, statuses, verifyOutcomes, handleOutcome, currentVersion: VERSION });
  return asset;
}

function nativeUpdateState(asset, state) {
  return {
    downloadId: 42,
    fileName: asset.name,
    version: asset.version,
    checksumUrl: asset.checksumUrl,
    state,
    lastCheckAt: Date.now(),
  };
}

test('action buttons show localized labels and the about dialog follows the selected language', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/');
  await page.locator('#tutorial-skip').click();
  await expect(page.locator('[data-screen="menu"]')).toHaveClass(/is-active/);

  await expect(page.locator('#btn-lang .icon-btn__label')).toHaveText('زبان');
  await expect(page.locator('#btn-settings .icon-btn__label')).toHaveText('تنظیمات');
  // Header is consolidated: theme/sound/help/about moved into Settings.
  await expect(page.locator('.topbar__actions .icon-btn')).toHaveCount(2);
  await page.locator('#btn-settings').click();
  await expect(page.locator('[data-seg="theme"]')).toBeVisible();
  await expect(page.locator('[data-seg="sound"]')).toBeVisible();
  await expect(page.locator('[data-act="open-help"]')).toHaveText('راهنما');
  await expect(page.locator('[data-act="open-about"]')).toHaveText('درباره');
  await page.locator('[data-act="open-help"]').click();
  await expect(page.locator('#modal-body')).toContainText('راهنما');
  await page.locator('.modal__close').click();

  await openAbout(page);
  await expect(page.locator('#modal-body h3')).toHaveText('دربارهٔ گره');
  await expect(page.locator('#modal-body')).toContainText(`نسخهٔ ${VERSION}`);
  await expect(page.locator('#modal-body')).toContainText('مهدی توفیقی نعیم');
  await expect(page.locator('#modal-body a[href="https://github.com/mehditofighi73"]')).toBeVisible();
  await expect(page.locator('#modal-body a[href="https://github.com/mehditofighi73/gereh-android"]')).toBeVisible();
  await expect(page.locator('#about-update')).toHaveText('بررسی و نصب بروزرسانی');
  await page.locator('.modal__close').click();

  await page.locator('#btn-lang').click();
  await expect(page.locator('#btn-settings .icon-btn__label')).toHaveText('Settings');
  await openAbout(page);
  await expect(page.locator('#modal-body h3')).toHaveText('About Gereh');
  await page.locator('.modal__actions [data-close]').click();

  await page.locator('[data-action="play"]').click();
  await expect(page.locator('[data-action="undo"] .tool__label')).toHaveText('Undo');
  await expect(page.locator('[data-action="redo"] .tool__label')).toHaveText('Redo');
  await expect(page.locator('[data-action="hint"] .tool__label')).toHaveText('Hint');
  await expect(page.locator('[data-action="knowledge-assist"] .tool__label')).toHaveText('Knowledge help');
  await expect(page.locator('[data-action="reset"] .tool__label')).toHaveText('Restart');

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
});

test('mobile touch jump visits every intermediate cell and closes a strand once', async ({ page }) => {
  await page.goto('/');
  await page.locator('#tutorial-skip').click();
  await expect(page.locator('[data-screen="menu"]')).toHaveClass(/is-active/);
  await page.locator('[data-action="play"]').click();
  await expect(page.locator('[data-screen="game"]')).toHaveClass(/is-active/);
  await page.screenshot({ path: 'test-results/mobile-menu-to-game.png', fullPage: true });

  const overflow = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.width + 1);

  await touchDrag(page, 2, 0);
  const completed = await page.evaluate(() => ({
    strand: window.__gereh.state.strands[1],
    moves: window.__gereh.state.moves,
    audioStarts: window.__audioStarts.length,
    pending: window.__gereh.state.pending,
  }));
  expect(completed.strand).toEqual([2, 1, 0]);
  expect(completed.moves).toBe(2);
  // Two placement notes (four oscillators) plus one two-note close phrase (four).
  expect(completed.audioStarts).toBe(8);
  expect(completed.pending).toBeNull();

  await touchDrag(page, 0, 1);
  const retraced = await page.evaluate(() => ({
    strand: window.__gereh.state.strands[1],
    audioStarts: window.__audioStarts.length,
  }));
  expect(retraced.strand).toEqual([0, 1]);
  expect(retraced.audioStarts).toBe(10);
  await page.screenshot({ path: 'test-results/mobile-retrace.png', fullPage: true });
});

test('mobile fast drag stops at a wall instead of skipping over it', async ({ page }) => {
  await page.goto('/');
  await page.locator('#tutorial-skip').click();
  await page.evaluate(() => {
    window.__gereh.startLevel(-1, 'sandbox', {
      id: 'mobile-wall-test',
      chapter: 0,
      name: { fa: 'آزمون مانع', en: 'Wall test' },
      w: 3,
      h: 2,
      colors: 1,
      walls: [[1, 0]],
      dots: [[0, 0, 0], [2, 0, 0]],
      solution: [[[0, 0], [0, 1], [1, 1], [2, 1], [2, 0]]],
      prefill: {},
      difficulty: 1,
    });
  });
  await touchDrag(page, 0, 2);
  const result = await page.evaluate(() => ({
    moves: window.__gereh.state.moves,
    strand: window.__gereh.state.strands[0],
    toast: document.getElementById('board-toast').textContent,
    toastHidden: document.getElementById('board-toast').hidden,
  }));
  expect(result.moves).toBe(0);
  expect(result.strand).toEqual([0]);
  expect(result.toastHidden).toBe(false);
  expect(result.toast).toContain('حفره');
});

test('mobile touch can resume around a wall without lifting the finger', async ({ page }) => {
  await page.goto('/');
  await page.locator('#tutorial-skip').click();
  await page.evaluate(() => {
    window.__gereh.startLevel(-1, 'sandbox', {
      id: 'mobile-wall-resume-test',
      chapter: 0,
      name: { fa: 'آزمون ادامه پس از مانع', en: 'Wall resume test' },
      w: 3,
      h: 2,
      colors: 1,
      walls: [[1, 0]],
      dots: [[0, 0, 0], [2, 1, 0]],
      solution: [[[0, 0], [0, 1], [1, 1], [2, 1], [2, 0]]],
      prefill: {},
      difficulty: 1,
    });
  });
  await touchSequence(page, [0, 1, 0, 3]);
  const result = await page.evaluate(() => ({
    strand: window.__gereh.state.strands[0],
    moves: window.__gereh.state.moves,
    pending: window.__gereh.state.pending,
    toast: document.getElementById('board-toast').textContent,
  }));
  expect(result.strand).toEqual([0, 3]);
  expect(result.moves).toBe(1);
  expect(result.pending).toBeNull();
  expect(result.toast).toContain('حفره');
});

test('knowledge assist completes one knot in early chapters and two in later chapters', async ({ page }) => {
  await page.addInitScript(() => { Math.random = () => 0; });
  await page.goto('/');
  await page.locator('#tutorial-skip').click();
  await page.locator('[data-action="play"]').click();
  await expect(page.locator('#btn-knowledge-assist')).toBeEnabled();
  await page.locator('#btn-knowledge-assist').click();
  await expect(page.locator('[data-knowledge-category="geography"]')).toBeVisible();
  await page.locator('[data-knowledge-category="geography"]').click();
  await expect(page.locator('[data-knowledge-answer]')).toHaveCount(4);

  const seenId = await page.evaluate(() => JSON.parse(localStorage.getItem('gereh.v1')).progress.knowledgeQuiz.seen.at(-1));
  const question = (await import('../../src/data/knowledge-questions.json', { with: { type: 'json' } })).default.questions.find((item) => item.id === seenId);
  const options = await page.locator('[data-knowledge-answer]').allTextContents();
  const correctIndex = options.indexOf(question.options[question.correctIndex]);
  expect(correctIndex).toBeGreaterThanOrEqual(0);
  await page.locator(`[data-knowledge-answer="${correctIndex}"]`).click();
  await expect(page.locator('#modal')).toBeHidden();

  const early = await page.evaluate(() => {
    const app = window.__gereh;
    return {
      completed: app.state.strands.filter((strand, color) => app.state.dotCells[color].every((dot) => strand.includes(dot))).length,
      moves: app.state.moves,
      seen: JSON.parse(localStorage.getItem('gereh.v1')).progress.knowledgeQuiz.seen.length,
    };
  });
  expect(early.completed).toBe(1);
  expect(early.moves).toBeGreaterThan(0);
  expect(early.seen).toBe(1);
  await expect(page.locator('#btn-knowledge-assist')).toBeDisabled();

  const chapterSixIndex = (await import('../../src/data/levels.js')).LEVELS.findIndex((level) => level.chapter === 6);
  expect(chapterSixIndex).toBeGreaterThanOrEqual(0);
  await page.evaluate((index) => window.__gereh.startLevel(index, 'campaign'), chapterSixIndex);
  await expect(page.locator('#btn-knowledge-assist')).toBeEnabled();
  await page.locator('#btn-knowledge-assist').click();
  await page.locator('[data-knowledge-category="history"]').click();
  const laterId = await page.evaluate(() => JSON.parse(localStorage.getItem('gereh.v1')).progress.knowledgeQuiz.seen.at(-1));
  const laterQuestion = (await import('../../src/data/knowledge-questions.json', { with: { type: 'json' } })).default.questions.find((item) => item.id === laterId);
  const laterOptions = await page.locator('[data-knowledge-answer]').allTextContents();
  const laterCorrectIndex = laterOptions.indexOf(laterQuestion.options[laterQuestion.correctIndex]);
  await page.locator(`[data-knowledge-answer="${laterCorrectIndex}"]`).click();
  await expect(page.locator('#modal')).toBeHidden();
  const later = await page.evaluate(() => {
    const app = window.__gereh;
    return app.state.strands.filter((strand, color) => app.state.dotCells[color].every((dot) => strand.includes(dot))).length;
  });
  expect(later).toBe(2);
});

test('knowledge quiz consumes a timed-out question and selects a different one next', async ({ page }) => {
  await page.goto('/');
  await page.locator('#tutorial-skip').click();
  await page.locator('[data-action="play"]').click();
  await page.locator('#btn-knowledge-assist').click();
  await page.locator('[data-knowledge-category="science-tech"]').click();
  const firstId = await page.evaluate(() => JSON.parse(localStorage.getItem('gereh.v1')).progress.knowledgeQuiz.seen.at(-1));
  await page.evaluate(() => {
    const realNow = Date.now.bind(Date);
    Date.now = () => realNow() + 31_000;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('#modal-body')).toContainText('زمان پاسخ‌گویی تمام شد');
  await expect(page.locator('#modal-body')).toContainText('پاسخ درست');
  await page.locator('[data-knowledge-next]').click();
  const secondId = await page.evaluate(() => JSON.parse(localStorage.getItem('gereh.v1')).progress.knowledgeQuiz.seen.at(-1));
  expect(secondId).not.toBe(firstId);
  await expect(page.locator('[data-knowledge-answer]')).toHaveCount(4);
});

test('Persian main menu and XP labels are fully localized', async ({ page }) => {
  await page.goto('/');
  await page.locator('#tutorial-skip').click();
  await expect(page.locator('#menu-xp')).toHaveText('۰ امتیاز تجربه');
  await expect(page.locator('#menu-xp')).not.toContainText('XP');
});

test('about updater checks GitHub and navigates to the exact latest stable APK asset', async ({ page }) => {
  const apiUrl = 'https://api.github.com/repos/mehditofighi73/gereh-android/releases/latest';
  const [major, minor, patch] = VERSION.split('.').map(Number);
  const releaseTag = `v${major}.${minor}.${patch + 1}`;
  const apkName = `gereh-${releaseTag}-android.apk`;
  const apkUrl = `https://github.com/mehditofighi73/gereh-android/releases/download/${releaseTag}/${apkName}`;
  await page.route(apiUrl, (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      tag_name: releaseTag,
      draft: false,
      prerelease: false,
      assets: [
        { name: apkName, browser_download_url: apkUrl },
        {
          name: `gereh-${releaseTag}-android-apk.sha256`,
          browser_download_url: `https://github.com/mehditofighi73/gereh-android/releases/download/${releaseTag}/gereh-${releaseTag}-android-apk.sha256`,
        },
      ],
    }),
  }));
  await page.route(apkUrl, (route) => route.abort());
  await page.goto('/');
  await page.locator('#tutorial-skip').click();
  await openAbout(page);
  const downloadRequest = page.waitForRequest((request) => request.url() === apkUrl);
  await page.locator('#about-update').click();
  await downloadRequest;
});

test('first launch opens interactive tutorial, replay works from settings, and color accessibility toggles cleanly', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-screen="tutorial"]')).toHaveClass(/is-active/);
  await expect(page.locator('#tutorial-next')).toBeDisabled();
  await page.locator('#tutorial-skip').click();
  await expect(page.locator('[data-screen="menu"]')).toHaveClass(/is-active/);

  // Reopen tutorial from Settings and toggle Color Accessibility Mode
  await page.locator('#btn-settings').click();
  const cbSeg = page.locator('[data-seg="colorblind"]');
  await cbSeg.locator('[data-val="on"]').click();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('gereh.v1')).settings);
  expect(stored.colorblind).toBe(true);
  expect(stored.tutorialDone).toBe(true);
  await page.locator('[data-act="replay-tutorial"]').click();
  await expect(page.locator('[data-screen="tutorial"]')).toHaveClass(/is-active/);
  await expect(page.locator('#tutorial-step-label')).toContainText('۱');
});

test('main menu tabs group every feature and preserve the selected tab after returning', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 720 });
  await page.goto('/');
  await page.locator('#tutorial-skip').click();

  await expect(page.locator('#menu-panel-home')).toBeVisible();
  await expect(page.locator('#menu-tab-home')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#menu-panel-home [data-action="play"]')).toBeVisible();
  await expect(page.locator('#menu-panel-home [data-action="daily"]')).toBeVisible();
  await expect(page.locator('#menu-panel-home [data-action="knotwork"]')).toBeVisible();

  await page.locator('#menu-tab-games').click();
  await expect(page.locator('#menu-panel-games')).toBeVisible();
  await expect(page.locator('#menu-panel-home')).toBeHidden();
  await expect(page.locator('#menu-panel-games [data-action="levels"]')).toBeVisible();
  await expect(page.locator('#menu-panel-games [data-action="mirror"]')).toBeVisible();
  await expect(page.locator('#menu-panel-games [data-action="live"]')).toBeVisible();

  // In RTL, ArrowLeft moves to the next tab visually and in tab order.
  await page.locator('#menu-tab-games').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#menu-panel-create')).toBeVisible();
  await expect(page.locator('#menu-tab-create')).toBeFocused();
  await expect(page.locator('#menu-panel-create [data-action="workshop"]')).toBeVisible();
  await expect(page.locator('#menu-panel-create [data-action="shamsa"]')).toBeVisible();
  await expect(page.locator('#menu-panel-create [data-action="sandbox"]')).toBeVisible();

  await page.keyboard.press('End');
  await expect(page.locator('#menu-panel-me')).toBeVisible();
  await expect(page.locator('#menu-panel-me [data-action="profile"]')).toBeVisible();
  await expect(page.locator('#menu-panel-me [data-action="gallery"]')).toBeVisible();
  await expect(page.locator('#menu-panel-me [data-action="settings"]')).toBeVisible();
  await page.keyboard.press('Home');
  await expect(page.locator('#menu-panel-home')).toBeVisible();

  await page.locator('#menu-panel-home [data-achievements-tab="missions"]').click();
  await expect(page.locator('[data-ach-tab="missions"]')).toHaveClass(/is-active/);
  await page.locator('.modal__close').click();

  await page.locator('#menu-tab-games').click();
  await page.locator('#menu-panel-games [data-action="levels"]').click();
  await expect(page.locator('[data-screen="levels"]')).toHaveClass(/is-active/);
  await expect(page.locator('.menu-tabbar')).toBeHidden();
  await page.locator('[data-screen="levels"] [data-action="back-to-menu"]').click();
  await expect(page.locator('[data-screen="menu"]')).toHaveClass(/is-active/);
  await expect(page.locator('#menu-panel-games')).toBeVisible();
  await expect(page.locator('#menu-tab-games')).toHaveAttribute('aria-selected', 'true');

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
});

test('update banner stays hidden by default and settings update toggles persist', async ({ page }) => {
  await page.route('https://api.github.com/repos/mehditofighi73/gereh-android/releases/latest', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ tag_name: `v${VERSION}`, draft: false, prerelease: false, assets: [] }),
  }));
  await page.goto('/');
  await page.locator('#tutorial-skip').click();
  await expect(page.locator('#update-banner')).toBeHidden();

  await page.locator('#btn-settings').click();
  await page.locator('[data-seg="updateDownload"] [data-val="off"]').click();
  await page.locator('[data-seg="updateMetered"] [data-val="on"]').click();
  await page.locator('[data-seg="updateCheck"] [data-val="off"]').click();
  const settings = await page.evaluate(() => JSON.parse(localStorage.getItem('gereh.v1')).settings);
  expect(settings.autoDownloadUpdate).toBe(false);
  expect(settings.updateOnMetered).toBe(true);
  expect(settings.autoUpdateCheck).toBe(false);
  await expect(page.locator('[data-act="restore-point"]')).toBeDisabled();
});

test('automatic check shows the update banner with progress affordances and snooze', async ({ page }) => {
  const [major, minor, patch] = VERSION.split('.').map(Number);
  const releaseTag = `v${major}.${minor}.${patch + 1}`;
  const apkName = `gereh-${releaseTag}-android.apk`;
  await page.route('https://api.github.com/repos/mehditofighi73/gereh-android/releases/latest', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      tag_name: releaseTag,
      draft: false,
      prerelease: false,
      body: '## تازه‌ها\n\n- بروزرسانی خودکار',
      assets: [
        { name: apkName, browser_download_url: `https://github.com/mehditofighi73/gereh-android/releases/download/${releaseTag}/${apkName}` },
        {
          name: `gereh-${releaseTag}-android-apk.sha256`,
          browser_download_url: `https://github.com/mehditofighi73/gereh-android/releases/download/${releaseTag}/gereh-${releaseTag}-android-apk.sha256`,
        },
      ],
    }),
  }));
  await page.goto('/');
  await page.locator('#tutorial-skip').click();
  const banner = page.locator('#update-banner');
  await expect(banner).toBeVisible();
  await expect(page.locator('#update-banner-text')).toContainText('منتشر شده');
  await expect(page.locator('#update-banner-notes')).toContainText('بروزرسانی خودکار');
  await expect(page.locator('#update-banner-primary')).toHaveText('دانلود کن');
  await expect(page.locator('#update-banner-progress')).toBeHidden();

  await page.locator('#update-banner-later').click();
  await expect(banner).toBeHidden();
  const settings = await page.evaluate(() => JSON.parse(localStorage.getItem('gereh.v1')).settings);
  expect(settings.updateSnoozedVersion).toBe(`${major}.${minor}.${patch + 1}`);
  expect(settings.updateSnoozedUntil).toBeGreaterThan(Date.now());
});

test("what's-new sheet shows once after an upgrade and never on fresh install", async ({ page }) => {
  await page.route('https://api.github.com/repos/mehditofighi73/gereh-android/releases/latest', (route) => route.abort());
  await page.addInitScript(() => {
    if (localStorage.getItem('gereh.v1')) return;
    localStorage.setItem('gereh.v1', JSON.stringify({
      settings: { lang: 'fa', tutorialDone: true, lastSeenVersion: '2.3.0' },
      progress: { levels: {}, daily: {} },
    }));
  });
  await page.goto('/');
  await expect(page.locator('#modal-body h3')).toHaveText('چه‌خبر؟');
  await expect(page.locator('#modal-body')).toContainText('مرحله‌های تکراری');
  await expect(page.locator('#modal-body')).not.toContainText('اعلان می‌گیری');
  await page.locator('#modal-body [data-close]').click();
  await expect(page.locator('#modal')).toBeHidden();

  await page.reload();
  await expect(page.locator('[data-screen="menu"]')).toHaveClass(/is-active/);
  await expect(page.locator('#modal')).toBeHidden();
  const lastSeen = await page.evaluate(() => JSON.parse(localStorage.getItem('gereh.v1')).settings.lastSeenVersion);
  expect(lastSeen).toBe(VERSION);
});

test('about modal mirrors update state with its own progress bar', async ({ page }) => {
  const [major, minor, patch] = VERSION.split('.').map(Number);
  const releaseTag = `v${major}.${minor}.${patch + 1}`;
  const apkName = `gereh-${releaseTag}-android.apk`;
  await page.route('https://api.github.com/repos/mehditofighi73/gereh-android/releases/latest', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      tag_name: releaseTag,
      draft: false,
      prerelease: false,
      body: 'تازه‌ها',
      assets: [
        { name: apkName, browser_download_url: `https://github.com/mehditofighi73/gereh-android/releases/download/${releaseTag}/${apkName}` },
        {
          name: `gereh-${releaseTag}-android-apk.sha256`,
          browser_download_url: `https://github.com/mehditofighi73/gereh-android/releases/download/${releaseTag}/gereh-${releaseTag}-android-apk.sha256`,
        },
      ],
    }),
  }));
  await page.goto('/');
  await page.locator('#tutorial-skip').click();
  await expect(page.locator('#update-banner')).toBeVisible();

  await openAbout(page);
  const progress = page.locator('#about-update-progress');
  await expect(progress).toHaveAttribute('role', 'progressbar');
  await expect(progress).toBeHidden();
  await expect(page.locator('#about-update-status')).toContainText('پیدا شد');
  await expect(page.locator('#about-update')).toBeEnabled();
  // Closing and reopening keeps the same shared update state.
  await page.locator('.modal__close').click();
  await openAbout(page);
  await expect(page.locator('#about-update-status')).toContainText('پیدا شد');
  await expect(page.locator('#update-banner')).toBeVisible();
});


test('checksum network error keeps the APK and retry re-verifies without re-downloading', async ({ page }) => {
  const [major, minor, patch] = VERSION.split('.').map(Number);
  const version = `${major}.${minor}.${patch + 1}`;
  const asset = {
    name: `gereh-v${version}-android.apk`,
    version,
    checksumUrl: `https://github.com/mehditofighi73/gereh-android/releases/download/v${version}/gereh-v${version}-android-apk.sha256`,
  };
  await installNativeUpdaterStub(page, {
    state: nativeUpdateState(asset, 'verify-pending'),
    statuses: [{ status: 'successful', downloadedBytes: 4_000_000, totalBytes: 4_000_000 }],
    verifyOutcomes: [
      { outcome: 'transient', valid: false, state: 'verify-pending' },
      { outcome: 'valid', valid: true, state: 'ready' },
    ],
  });
  await page.goto('/');
  await expect(page.locator('#update-banner')).toBeVisible();
  await expect(page.locator('#update-banner-text')).toContainText('بررسی سلامت فایل به‌خاطر شبکه کامل نشد');
  await expect(page.locator('#update-banner-primary')).toHaveText('تلاش دوباره');
  let calls = await page.evaluate(() => window.__updaterCalls);
  expect(calls.verify).toBe(1);
  expect(calls.downloadApk).toBe(0);

  await page.locator('#update-banner-primary').click();
  await expect(page.locator('#update-banner-text')).toContainText('آمادهٔ نصب است');
  calls = await page.evaluate(() => window.__updaterCalls);
  expect(calls.verify).toBe(2);
  expect(calls.downloadApk).toBe(0);

  await openAbout(page);
  await expect(page.locator('#about-update-diagnostics')).toContainText('آخرین بررسی');
  await expect(page.locator('#about-update-diagnostics')).toContainText('آمادهٔ نصب');
});

test('transient download failure waits for automatic retry; permanent failure explains itself', async ({ page }) => {
  const [major, minor, patch] = VERSION.split('.').map(Number);
  const version = `${major}.${minor}.${patch + 1}`;
  const asset = {
    name: `gereh-v${version}-android.apk`,
    version,
    checksumUrl: `https://github.com/mehditofighi73/gereh-android/releases/download/v${version}/gereh-v${version}-android-apk.sha256`,
  };
  await installNativeUpdaterStub(page, {
    state: nativeUpdateState(asset, 'downloading'),
    statuses: [{ status: 'failed', reason: 1003, downloadedBytes: 10, totalBytes: 100 }],
    handleOutcome: { retryScheduled: true, transient: true, kind: 'http-data', attempt: 1 },
  });
  await page.goto('/');
  await expect(page.locator('#update-banner-text')).toContainText('تلاش خودکار بعدی');
  await expect(page.locator('#update-banner-primary')).toHaveText('تلاش دوباره');
  const calls = await page.evaluate(() => window.__updaterCalls);
  expect(calls.handleFailure).toBe(1);
});

test('insufficient-space download failure shows an accurate permanent message', async ({ page }) => {
  const [major, minor, patch] = VERSION.split('.').map(Number);
  const version = `${major}.${minor}.${patch + 1}`;
  const asset = {
    name: `gereh-v${version}-android.apk`,
    version,
    checksumUrl: `https://github.com/mehditofighi73/gereh-android/releases/download/v${version}/gereh-v${version}-android-apk.sha256`,
  };
  await installNativeUpdaterStub(page, {
    state: nativeUpdateState(asset, 'downloading'),
    statuses: [{ status: 'failed', reason: 1005, downloadedBytes: 10, totalBytes: 100 }],
    handleOutcome: { retryScheduled: false, transient: false, kind: 'insufficient-space', attempt: 0 },
  });
  await page.goto('/');
  await expect(page.locator('#update-banner-text')).toContainText('فضای کافی');
  await expect(page.locator('#update-banner-primary')).toHaveText('تلاش دوباره');
});

test('paused download waits for network and then resumes to ready', async ({ page }) => {
  const [major, minor, patch] = VERSION.split('.').map(Number);
  const version = `${major}.${minor}.${patch + 1}`;
  const asset = {
    name: `gereh-v${version}-android.apk`,
    version,
    checksumUrl: `https://github.com/mehditofighi73/gereh-android/releases/download/v${version}/gereh-v${version}-android-apk.sha256`,
  };
  await installNativeUpdaterStub(page, {
    state: nativeUpdateState(asset, 'downloading'),
    statuses: [
      { status: 'paused', reason: 2, downloadedBytes: 1_000_000, totalBytes: 4_000_000 },
      { status: 'paused', reason: 2, downloadedBytes: 1_000_000, totalBytes: 4_000_000 },
      { status: 'successful', downloadedBytes: 4_000_000, totalBytes: 4_000_000 },
    ],
    verifyOutcomes: [{ outcome: 'valid', valid: true, state: 'ready' }],
  });
  await page.goto('/');
  await expect(page.locator('#update-banner-text')).toContainText('منتظر برگشتن اینترنت');
  await expect(page.locator('#update-banner-percent')).toHaveText('۲۵٪');
  await expect(page.locator('#update-banner-text')).toContainText('آمادهٔ نصب است', { timeout: 5000 });
});

test('manual update check shows network error and diagnostics without consuming the throttle', async ({ page }) => {
  const lastCheckAt = Date.now() - 1000;
  await page.route(
    'https://api.github.com/repos/mehditofighi73/gereh-android/releases/latest',
    (route) => route.abort(),
  );
  await page.addInitScript(({ currentVersion, lastCheckAt }) => {
    localStorage.setItem('gereh.v1', JSON.stringify({
      settings: {
        lang: 'fa',
        tutorialDone: true,
        lastSeenVersion: currentVersion,
        updateLastCheckAt: lastCheckAt,
      },
      progress: { levels: {}, daily: {} },
    }));
  }, { currentVersion: VERSION, lastCheckAt });
  await page.goto('/');
  await openAbout(page);
  await expect(page.locator('#about-update-diagnostics')).toContainText('آخرین بررسی');
  await page.locator('#about-update').click();
  await expect(page.locator('#about-update-status')).toContainText('ارتباط با شبکه برقرار نشد');
  await expect(page.locator('#about-update')).toHaveText('تلاش دوباره');
  const settings = await page.evaluate(
    () => JSON.parse(localStorage.getItem('gereh.v1')).settings);
  expect(settings.updateLastCheckAt).toBe(lastCheckAt);
  expect(settings.updateLastCheckFailureAt).toBeGreaterThan(lastCheckAt);
});

test('fresh install tutorial screen is active and its canvas is actually painted', async ({ page }) => {
  await page.route('https://api.github.com/repos/mehditofighi73/gereh-android/releases/latest', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('[data-screen="tutorial"]')).toHaveClass(/is-active/);
  await expect(page.locator('#tutorial-step-title')).not.toHaveText('—');
  await expect(page.locator('#tutorial-step-title')).not.toBeEmpty();

  const paintedPixels = () => page.evaluate(() => {
    const canvas = document.getElementById('tutorial-canvas');
    const ctx = canvas.getContext('2d');
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let painted = 0;
    const colors = new Set();
    for (let i = 0; i < data.length; i += 16) {
      if (data[i + 3] > 0) {
        painted++;
        colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
      }
    }
    return { painted, distinct: colors.size, width: canvas.width, height: canvas.height };
  });

  // The render loop runs on requestAnimationFrame; poll until painted.
  await expect.poll(async () => (await paintedPixels()).painted, { timeout: 5_000 })
    .toBeGreaterThan(500);
  const first = await paintedPixels();
  expect(first.width).toBeGreaterThan(0);
  expect(first.distinct).toBeGreaterThan(3);

  // Replay path (from help/settings) must paint too, not just first run.
  await page.locator('#tutorial-skip').click();
  await expect(page.locator('[data-screen="menu"]')).toHaveClass(/is-active/);
  await page.evaluate(() => window.__gereh.startTutorial(0));
  await expect(page.locator('[data-screen="tutorial"]')).toHaveClass(/is-active/);
  await expect.poll(async () => (await paintedPixels()).painted, { timeout: 5_000 })
    .toBeGreaterThan(500);
});


test('bridge pack: crossing strands solve level 1 end to end', async ({ page }) => {
  await page.route('https://api.github.com/repos/mehditofighi73/gereh-android/releases/latest', (route) => route.abort());
  await page.addInitScript((currentVersion) => {
    localStorage.setItem('gereh.v1', JSON.stringify({
      settings: { lang: 'fa', tutorialDone: true, bridgeIntroSeen: true, lastSeenVersion: currentVersion },
      progress: { levels: {}, daily: {} },
    }));
  }, VERSION);
  await page.goto('/');
  await page.evaluate(() => window.__gereh.startBridgeLevel(0));
  await expect(page.locator('[data-screen="game"]')).toHaveClass(/is-active/);
  const def = BRIDGE_LEVELS[0];
  for (const path of def.solution) {
    const cells = path.map(([x, y]) => y * def.w + x);
    await touchSequence(page, cells);
  }
  await expect(page.locator('#modal')).toBeVisible({ timeout: 5000 });
  const done = await page.evaluate(() => window.__gereh.store.isBridgeDone('bridge-01'));
  expect(done).toBe(true);
});

test('daily calendar in Persian is a true Jalali month grid', async ({ page }) => {
  await page.route('https://api.github.com/repos/mehditofighi73/gereh-android/releases/latest', (route) => route.abort());
  await page.addInitScript((currentVersion) => {
    localStorage.setItem('gereh.v1', JSON.stringify({
      settings: { lang: 'fa', tutorialDone: true, lastSeenVersion: currentVersion },
      progress: { levels: {}, daily: {} },
    }));
  }, VERSION);
  await page.goto('/');
  await page.evaluate(() => {
    window.__gereh.renderDailyHub();
    document.querySelectorAll('.screen').forEach((s) => {
      s.classList.toggle('is-active', s.dataset.screen === 'daily-hub');
    });
  });
  const cells = page.locator('#daily-cal-grid .daily-day:not(.is-blank)');
  const count = await cells.count();
  expect([29, 30, 31]).toContain(count);
  // Day numbers are Jalali 1..N and the today cell carries today's key.
  await expect(cells.first()).toHaveText('۱');
  const today = page.locator('#daily-cal-grid .daily-day.is-today');
  await expect(today).toHaveCount(1);
  const todayKey = await today.getAttribute('data-daily-date');
  const expectedKey = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  expect(todayKey).toBe(expectedKey);
  // Label is a Jalali month name + 140x year, not a Gregorian label.
  await expect(page.locator('#daily-cal-label')).toContainText('۱۴۰');
});

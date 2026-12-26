import { test, expect } from '@playwright/test';

test('60-tile Knotwork pan and pinch stay within the mobile frame budget', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 360, height: 740 });

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  await page.addInitScript(() => {
    const nativeRequestAnimationFrame = window.requestAnimationFrame.bind(window);
    window.__knotworkFrameDurations = [];
    window.__knotworkFrameIntervals = [];
    window.__lastKnotworkFrameTimestamp = null;
    window.__measureKnotworkFrames = false;
    window.requestAnimationFrame = (callback) => nativeRequestAnimationFrame((timestamp) => {
      const startedAt = performance.now();
      try {
        return callback(timestamp);
      } finally {
        if (window.__measureKnotworkFrames) {
          if (window.__lastKnotworkFrameTimestamp !== null) {
            window.__knotworkFrameIntervals.push(timestamp - window.__lastKnotworkFrameTimestamp);
          }
          window.__lastKnotworkFrameTimestamp = timestamp;
          window.__knotworkFrameDurations.push(performance.now() - startedAt);
        }
      }
    });
  });

  await page.goto('/');
  await page.locator('#tutorial-skip').click();
  await expect(page.locator('[data-screen="menu"]')).toHaveClass(/is-active/);

  const setup = await page.evaluate(async () => {
    const [{ createKnotworkCanvas }, { KNOTWORK_TILES }] = await Promise.all([
      import('/src/render/knotwork-canvas.js'),
      import('/src/core/knotwork.js'),
    ]);

    const host = document.createElement('div');
    host.id = 'knotwork-performance-fixture';
    Object.assign(host.style, {
      position: 'fixed',
      inset: '0 auto auto 0',
      width: '360px',
      height: '360px',
      zIndex: '99999',
      background: '#101820',
      touchAction: 'none',
    });
    const canvas = document.createElement('canvas');
    canvas.id = 'knotwork-performance-canvas';
    canvas.style.touchAction = 'none';
    host.appendChild(canvas);
    document.body.appendChild(host);

    const view = createKnotworkCanvas(canvas);
    const catalog = KNOTWORK_TILES;
    view.setData({
      catalog,
      unlockedIds: catalog.map((tile) => tile.id),
      prefs: {
        activePalette: 'turquoise',
        background: 'deep',
        lineStyle: 'filigree',
        density: 2,
        frame: 'hairline',
        reducedMotion: false,
      },
    });
    view.start();
    view.fitView();
    window.__knotworkPerformanceView = view;
    return {
      catalogCount: catalog.length,
      rect: (() => {
        const r = canvas.getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width, height: r.height };
      })(),
    };
  });

  expect(setup.catalogCount).toBe(60);

  await page.waitForFunction(() => (
    window.__knotworkPerformanceView?.camera.zoom <= 0.43
  ));
  const drawnCount = await page.evaluate(() => window.__knotworkPerformanceView.render(performance.now()));
  expect(drawnCount).toBe(60);

  await page.evaluate(() => {
    window.__knotworkFrameDurations.length = 0;
    window.__knotworkFrameIntervals.length = 0;
    window.__lastKnotworkFrameTimestamp = null;
    window.__measureKnotworkFrames = true;
  });

  const x = setup.rect.left + setup.rect.width / 2;
  const y = setup.rect.top + setup.rect.height / 2;

  // Pan the real canvas with a touch pointer.
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ id: 1, x, y }],
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ id: 1, x: x + 42, y: y + 28 }],
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ id: 1, x: x + 76, y: y + 52 }],
  });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

  // Pinch outward to exercise the animated zoom path under the same CPU limit.
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { id: 1, x: x - 42, y },
      { id: 2, x: x + 42, y },
    ],
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [
      { id: 1, x: x - 54, y },
      { id: 2, x: x + 54, y },
    ],
  });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

  await page.waitForFunction(() => window.__knotworkFrameDurations.length >= 120, undefined, {
    timeout: 45_000,
  });

  const metrics = await page.evaluate(() => {
    const samples = window.__knotworkFrameDurations.slice(20);
    const sorted = [...samples].sort((a, b) => a - b);
    const intervals = window.__knotworkFrameIntervals.slice(20).sort((a, b) => a - b);
    const percentile = (values, p) => values[Math.min(values.length - 1, Math.ceil(values.length * p) - 1)];
    const camera = window.__knotworkPerformanceView.camera;
    return {
      samples: sorted.length,
      p50RenderMs: percentile(sorted, 0.50),
      p95RenderMs: percentile(sorted, 0.95),
      p95FrameIntervalMs: percentile(intervals, 0.95),
      maxMs: sorted[sorted.length - 1],
      zoom: camera.zoom,
    };
  });

  await page.evaluate(() => {
    window.__measureKnotworkFrames = false;
    window.__knotworkPerformanceView.stop();
  });
  await cdp.detach();

  console.log(
    `Knotwork 60-tile mobile benchmark (4x CPU): ${JSON.stringify(metrics)}`,
  );

  expect(metrics.samples).toBeGreaterThanOrEqual(100);
  expect(metrics.zoom).toBeGreaterThan(0.35);
  expect(metrics.zoom).toBeLessThanOrEqual(3.2);
  expect(metrics.p95RenderMs).toBeLessThan(16);
});

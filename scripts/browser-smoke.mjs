import { chromium } from 'playwright';
import { spawn } from 'node:child_process';

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], { stdio: 'ignore' });
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch('http://127.0.0.1:4173/');
      if (response.ok) { ready = true; break; }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!ready) throw new Error('Vite preview server did not become ready.');

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack || error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__gereh), { timeout: 10000 });
  const active = () => page.locator('.screen.is-active').getAttribute('data-screen');
  if (await active() !== 'menu') throw new Error('Initial menu failed.');

  await page.locator('[data-action="levels"]').tap();
  if (await active() !== 'levels') throw new Error('Levels navigation failed.');
  await page.locator('.screen.is-active [data-action="back-to-menu"]').tap();

  await page.locator('[data-action="play"]').tap();
  if (await active() !== 'game') throw new Error('Play did not open the game.');
  const canvas = await page.locator('#board').evaluate((node) => ({ width: node.width, height: node.height }));
  if (canvas.width < 100 || canvas.height < 100) throw new Error('Game canvas failed to initialize.');
  await page.locator('[data-action="back-to-levels"]').tap();
  await page.locator('.screen.is-active [data-action="back-to-menu"]').tap();

  await page.locator('#btn-settings').tap();
  if (await page.locator('#modal').isHidden()) throw new Error('Settings did not open.');
  await page.locator('.modal__close').tap();
  if (!(await page.locator('#modal').isHidden())) throw new Error('Modal close button did not close settings.');

  await page.locator('#btn-help').tap();
  if (await page.locator('#modal').isHidden()) throw new Error('Help did not open.');
  await page.locator('.modal__close').tap();
  if (!(await page.locator('#modal').isHidden())) throw new Error('Modal close button did not close help.');

  await page.locator('[data-action="daily"]').tap();
  if (await active() !== 'game') throw new Error('Daily challenge button did not open a game.');
  await page.locator('[data-action="back-to-levels"]').tap();
  if (await active() !== 'levels') throw new Error('Daily back navigation failed.');
  await page.locator('.screen.is-active [data-action="back-to-menu"]').tap();

  await page.locator('[data-action="sandbox"]').tap();
  if (await active() !== 'game') throw new Error('Sandbox button failed.');
  await page.locator('[data-action="back-to-levels"]').tap();

  if (errors.length) throw new Error('Browser runtime errors:\\n' + errors.join('\\n'));
  console.log('Stable-baseline mobile browser smoke passed: boot, navigation, gameplay, canvas, settings/help modals, daily and sandbox.');
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}

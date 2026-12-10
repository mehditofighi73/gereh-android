import { chromium } from 'playwright';
import { spawn } from 'node:child_process';

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], {
  stdio: 'ignore',
});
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
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.stack || error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(message.text());
  });

  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__gereh), { timeout: 10000 });
  if (pageErrors.length) throw new Error('Browser boot errors:\n' + pageErrors.join('\n'));

  const activeScreen = async () => page.locator('.screen.is-active').getAttribute('data-screen');
  if (await activeScreen() !== 'menu') throw new Error('Initial menu screen is not active.');

  await page.locator('[data-action="levels"]').tap();
  if (await activeScreen() !== 'levels') throw new Error('Levels button did not navigate to the levels screen.');

  await page.locator('[data-action="back-to-menu"]').first().tap();
  if (await activeScreen() !== 'menu') throw new Error('Back-to-menu button did not navigate to the menu.');

  await page.locator('[data-action="play"]').tap();
  if (await activeScreen() !== 'game') throw new Error('Play button did not open the game screen.');

  const board = await page.locator('#board').evaluate((canvas) => ({ width: canvas.width, height: canvas.height }));
  if (board.width < 100 || board.height < 100) throw new Error('Game board canvas was not initialized.');

  await page.locator('[data-action="back-to-levels"]').tap();
  if (await activeScreen() !== 'levels') throw new Error('Game back button did not return to levels.');

  await page.locator('#btn-settings').tap();
  if (await page.locator('#modal').isHidden()) throw new Error('Settings button did not open the modal.');

  await page.locator('.modal__close').tap();
  if (!(await page.locator('#modal').isHidden())) throw new Error('Modal close button did not close the modal.');

  if (pageErrors.length) throw new Error('Browser runtime errors:\n' + pageErrors.join('\n'));
  console.log('Browser smoke passed: boot, menu, levels, play, canvas, back navigation, settings modal.');
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}

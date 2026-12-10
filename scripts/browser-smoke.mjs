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
  page.setDefaultTimeout(7000);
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
  console.log('PASS boot + initial menu');

  await page.locator('[data-action="levels"]').tap();
  if (await activeScreen() !== 'levels') throw new Error('Levels button did not navigate to the levels screen.');
  console.log('PASS levels navigation');

  await page.locator('[data-action="back-to-menu"]').first().tap();
  if (await activeScreen() !== 'menu') throw new Error('Back-to-menu button did not navigate to the menu.');

  await page.locator('[data-action="play"]').tap();
  if (await activeScreen() !== 'game') throw new Error('Play button did not open the game screen.');
  console.log('PASS gameplay + canvas');

  const board = await page.locator('#board').evaluate((canvas) => ({ width: canvas.width, height: canvas.height }));
  if (board.width < 100 || board.height < 100) throw new Error('Game board canvas was not initialized.');

  await page.locator('[data-action="back-to-levels"]').tap();
  if (await activeScreen() !== 'levels') throw new Error('Game back button did not return to levels.');

  await page.locator('#btn-settings').tap();
  if (await page.locator('#modal').isHidden()) throw new Error('Settings button did not open the modal.');

  await page.locator('.modal__scrim').tap({ position: { x: 5, y: 5 } });
  if (!(await page.locator('#modal').isHidden())) throw new Error('Modal scrim did not close the modal.');

  await page.locator('.screen.is-active [data-action="back-to-menu"]').tap();
  console.log('PASS return to menu');

  await page.locator('[data-action="daily"]').tap();
  if (await activeScreen() !== 'daily') throw new Error('Daily archive button did not open the daily screen.');
  console.log('PASS daily archive');
  await page.locator('.screen.is-active [data-action="back-to-menu"]').tap();

  await page.locator('[data-action="studio"]').tap();
  if (await activeScreen() !== 'studio') throw new Error('Studio button did not open the studio screen.');
  console.log('PASS studio');
  await page.locator('[data-action="motif-lab"]').tap();
  if (await activeScreen() !== 'motif') throw new Error('Motif Lab button did not open the motif screen.');
  console.log('PASS motif lab');
  await page.locator('[data-action="motif-add-point"]').tap();
  if (!((await page.locator('#motif-point-count').innerText()).trim())) throw new Error('Motif point counter did not update.');
  await page.locator('[data-action="motif-back"]').tap();
  if (await activeScreen() !== 'studio') throw new Error('Motif back button did not return to Studio.');
  await page.locator('.screen.is-active [data-action="back-to-menu"]').tap();

  await page.locator('[data-action="tutorial"]').tap();
  if (await activeScreen() !== 'game') throw new Error('Tutorial button did not open the tutorial game.');
  if (await page.locator('#tutorial-coach').isHidden()) throw new Error('Tutorial coach did not appear.');
  await page.locator('[data-action="tutorial-skip"]').tap();
  if (await activeScreen() !== 'menu') throw new Error('Tutorial skip button did not return to the menu.');

  await page.locator('[data-action="achievements"]').tap();
  if (await page.locator('#modal').isHidden()) throw new Error('Achievements button did not open its modal.');
  await page.locator('.modal__scrim').tap({ position: { x: 5, y: 5 } });
  if (!(await page.locator('#modal').isHidden())) throw new Error('Achievements modal scrim did not work.');

  if (pageErrors.length) throw new Error('Browser runtime errors:\n' + pageErrors.join('\n'));
  console.log('Browser smoke passed: boot, navigation, gameplay, daily, studio, motif editing, tutorial, achievements, and modal controls.');
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}

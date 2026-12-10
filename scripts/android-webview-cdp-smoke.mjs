import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';

const run = (args) => execFileSync('adb', args, { encoding: 'utf8' }).trim();
const pid = run(['shell', 'pidof', '-s', 'app.gereh.puzzle']);
if (!pid) throw new Error('Could not find the running Gereh Android process.');
run(['forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`]);

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222', { timeout: 15000 });
try {
  const pages = browser.contexts().flatMap((context) => context.pages());
  if (!pages.length) throw new Error('Android WebView exposed no debuggable page.');
  const page = pages[0];
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack || error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

  const snapshot = await page.evaluate(() => ({
    url: location.href,
    readyState: document.readyState,
    title: document.title,
    hasDocumentElement: Boolean(document.documentElement),
    hasHead: Boolean(document.head),
    hasBody: Boolean(document.body),
    bodyText: document.body?.innerText?.slice(0, 1000) || '',
    appRoot: document.querySelector('#app')?.innerText?.slice(0, 1000) || '',
    appBooted: Boolean(window.__gereh),
    bootStatus: window.__gerehBootStatus || null,
    bootError: window.__gerehBootError || null,
    activeScreen: document.querySelector('.screen.is-active')?.getAttribute('data-screen') || null,
    scriptSources: [...document.scripts].map((item) => item.src),
    styleSheets: document.styleSheets.length,
  }));
  console.log('=== Android WebView DOM snapshot ===');
  console.log(JSON.stringify(snapshot, null, 2));
  await page.screenshot({ path: 'artifacts/android-webview/cdp-initial.png', fullPage: true });

  if (!snapshot.hasDocumentElement || !snapshot.hasBody) throw new Error('WebView document did not commit.');
  if (!snapshot.appBooted) throw new Error('Gereh app JavaScript did not initialize in Android WebView.');
  if (snapshot.activeScreen !== 'menu') throw new Error(`Unexpected initial screen: ${snapshot.activeScreen}`);

  await page.locator('[data-action="levels"]').click();
  if (await page.locator('.screen.is-active').getAttribute('data-screen') !== 'levels') {
    throw new Error('Android WebView levels button did not respond.');
  }
  await page.locator('.screen.is-active [data-action="back-to-menu"]').click();
  await page.locator('[data-action="play"]').click();
  if (await page.locator('.screen.is-active').getAttribute('data-screen') !== 'game') {
    throw new Error('Android WebView play button did not respond.');
  }
  await page.screenshot({ path: 'artifacts/android-webview/cdp-game.png', fullPage: true });
  await page.locator('[data-action="back-to-levels"]').click();
  await page.locator('.screen.is-active [data-action="back-to-menu"]').click();
  await page.locator('#btn-settings').click();
  if (await page.locator('#modal').isHidden()) throw new Error('Android WebView settings button did not open.');
  await page.locator('.modal__close').click();
  if (!(await page.locator('#modal').isHidden())) throw new Error('Android WebView modal close did not work.');

  if (errors.length) throw new Error('Android WebView JavaScript errors:\\n' + errors.join('\\n'));
  console.log('PASS: real Android WebView boot, levels, play, back navigation and settings controls.');
} finally {
  await browser.close();
}

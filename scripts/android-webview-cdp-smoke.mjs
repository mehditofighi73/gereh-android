import { execFileSync } from 'node:child_process';
import { writeFile, mkdir } from 'node:fs/promises';

const run = (args) => execFileSync('adb', args, { encoding: 'utf8', timeout: 10000 }).trim();
const hardStop = setTimeout(() => { console.error('CDP smoke hard timeout'); process.exit(2); }, 45000);
const pid = run(['shell', 'pidof', '-s', 'app.gereh.puzzle']);
if (!pid) throw new Error('Could not find the running Gereh Android process.');
run(['forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`]);

const targets = await fetch('http://127.0.0.1:9222/json', { signal: AbortSignal.timeout(5000) }).then((r) => r.json());
console.log('Android WebView CDP targets:', JSON.stringify(targets.map(({type,url,title,id}) => ({type,url,title,id}))));
const target = targets.find((item) => item.type === 'page' && (item.url.startsWith('https://localhost') || item.url.startsWith('http://localhost')) && item.webSocketDebuggerUrl)
  || targets.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
if (!target) throw new Error('Android WebView exposed no debuggable page: ' + JSON.stringify(targets));
console.log('Selected WebView target:', target.url, target.title);

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('WebView CDP socket open timed out.')), 5000);
  ws.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
  ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('WebView CDP socket failed to open.')); }, { once: true });
});

let nextId = 0;
const pending = new Map();
const runtimeErrors = [];
const knownWarnings = [];
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.method === 'Runtime.exceptionThrown') runtimeErrors.push(message.params.exceptionDetails.text);
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
    const line = message.params.args.map((arg) => arg.value || arg.description || '').join(' ');
    if (line.includes('Error injecting safe area CSS')) knownWarnings.push(line);
    else runtimeErrors.push(line);
  }
  if (message.id && pending.has(message.id)) {
    const item = pending.get(message.id);
    pending.delete(message.id);
    clearTimeout(item.timer);
    if (message.error) item.reject(new Error(message.error.message));
    else item.resolve(message.result || {});
  }
});

function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`CDP command timed out: ${method}`));
    }, 10000);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.text);
  return response.result?.value;
}
async function tap(selector) {
  const point = await evaluate(`(() => { const e=document.querySelector(${JSON.stringify(selector)}); if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
  if (!point) throw new Error('Android WebView could not find tappable element: ' + selector);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: point.x, y: point.y, id: 1, radiusX: 2, radiusY: 2, force: 1 }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await new Promise((resolve) => setTimeout(resolve, 300));
}
async function screenshot(name) {
  const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  await mkdir('artifacts/android-webview', { recursive: true });
  await writeFile(`artifacts/android-webview/${name}`, Buffer.from(result.data, 'base64'));
}

try {
  await send('Runtime.enable');
  await send('Page.enable');
  const snapshot = await evaluate(`(() => ({
    url: location.href,
    readyState: document.readyState,
    title: document.title,
    hasDocumentElement: !!document.documentElement,
    hasHead: !!document.head,
    hasBody: !!document.body,
    bodyText: document.body?.innerText?.slice(0,1000) || '',
    appRoot: document.querySelector('#app')?.innerText?.slice(0,1000) || '',
    appBooted: !!window.__gereh,
    bootStatus: window.__gerehBootStatus || null,
    bootError: window.__gerehBootError || window.__gerehRuntimeError || null,
    activeScreen: document.querySelector('.screen.is-active')?.getAttribute('data-screen') || null,
    scriptSources: [...document.scripts].map(x => x.src),
    styleSheets: document.styleSheets.length
  }))()`);
  console.log('=== Android WebView DOM snapshot ===');
  console.log(JSON.stringify(snapshot, null, 2));
  await screenshot('cdp-initial.png');

  if (!snapshot.hasDocumentElement || !snapshot.hasBody) throw new Error('WebView document did not commit.');
  if (!snapshot.appBooted) throw new Error('Gereh app JavaScript did not initialize in Android WebView.');
  if (snapshot.activeScreen !== 'menu') throw new Error(`Unexpected initial screen: ${snapshot.activeScreen}`);

  await tap('[data-action="levels"]');
  let active = await evaluate("document.querySelector('.screen.is-active')?.getAttribute('data-screen')");
  if (active !== 'levels') throw new Error('Android WebView levels button did not respond: ' + active);
  await tap('.screen.is-active [data-action="back-to-menu"]');
  await tap('[data-action="play"]');
  active = await evaluate("document.querySelector('.screen.is-active')?.getAttribute('data-screen')");
  if (active !== 'game') throw new Error('Android WebView play button did not respond: ' + active);
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const canvasState = await evaluate(`(() => {
    const canvas = document.querySelector('#board');
    const wrap = document.querySelector('#board-wrap');
    const rect = canvas?.getBoundingClientRect();
    const wrapRect = wrap?.getBoundingClientRect();
    const ctx = canvas?.getContext('2d');
    const pixel = ctx && canvas.width && canvas.height
      ? Array.from(ctx.getImageData(Math.floor(canvas.width/2), Math.floor(canvas.height/2), 1, 1).data)
      : null;
    return {
      canvasExists: !!canvas,
      canvasWidth: canvas?.width || 0,
      canvasHeight: canvas?.height || 0,
      canvasRect: rect ? {x:rect.x,y:rect.y,width:rect.width,height:rect.height} : null,
      wrapRect: wrapRect ? {x:wrapRect.x,y:wrapRect.y,width:wrapRect.width,height:wrapRect.height} : null,
      context2d: !!ctx,
      centerPixel: pixel,
      canvasDisplay: canvas ? getComputedStyle(canvas).display : null,
      canvasVisibility: canvas ? getComputedStyle(canvas).visibility : null,
      canvasOpacity: canvas ? getComputedStyle(canvas).opacity : null,
      canvasZIndex: canvas ? getComputedStyle(canvas).zIndex : null,
      canvasPointerEvents: canvas ? getComputedStyle(canvas).pointerEvents : null,
      level: window.__gereh?.level ? {
        id: window.__gereh.level.id,
        name: window.__gereh.level.name,
        w: window.__gereh.level.w,
        h: window.__gereh.level.h,
        dots: window.__gereh.level.dots,
        walls: window.__gereh.level.walls
      } : null,
      state: window.__gereh?.state ? {
        colors: window.__gereh.state.colors,
        dotCells: window.__gereh.state.dotCells,
        strands: window.__gereh.state.strands,
        walls: window.__gereh.state.walls,
        occupancy: window.__gereh.state.occupancy
      } : null,
      rendererLayout: window.__gereh?.renderer?.layout || null,
      visibilityState: document.visibilityState,
      rafType: typeof requestAnimationFrame
    };
  })()`);
  console.log('=== Android WebView canvas diagnostics ===');
  console.log(JSON.stringify(canvasState, null, 2));
  await screenshot('cdp-game.png');
  const androidGameShot = execFileSync('adb', ['exec-out', 'screencap', '-p'], { timeout: 10000 });
  await mkdir('artifacts/android-webview', { recursive: true });
  await writeFile('artifacts/android-webview/android-game.png', androidGameShot);
  console.log('Captured the real Android emulator screen while the game was active.');
  if (!canvasState.canvasExists || !canvasState.context2d || canvasState.canvasWidth < 100 || canvasState.canvasHeight < 100) {
    throw new Error('Android WebView game canvas did not initialize correctly.');
  }
  if (!canvasState.centerPixel || canvasState.centerPixel[3] === 0) {
    throw new Error('Android WebView game canvas is transparent; the board renderer did not paint.');
  }
  await tap('[data-action="back-to-levels"]');
  await tap('.screen.is-active [data-action="back-to-menu"]');
  await tap('#btn-settings');
  const modalOpen = await evaluate("!document.querySelector('#modal').hidden");
  if (!modalOpen) throw new Error('Android WebView settings button did not open.');
  await tap('.modal__close');
  const modalClosed = await evaluate("document.querySelector('#modal').hidden");
  if (!modalClosed) throw new Error('Android WebView modal close did not work.');

  if (knownWarnings.length) console.log('Known non-fatal Capacitor safe-area timing warning:', knownWarnings.join(' | '));
  if (runtimeErrors.length) throw new Error('Android WebView JavaScript errors:\\n' + runtimeErrors.join('\\n'));
  console.log('PASS: real Android WebView boot, levels, play, back navigation and settings controls.');
} finally {
  clearTimeout(hardStop);
  ws.close();
}

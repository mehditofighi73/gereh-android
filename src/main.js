import '@fontsource/vazirmatn/400.css';
import '@fontsource/vazirmatn/500.css';
import '@fontsource/vazirmatn/700.css';
import { createApp } from './app.js';
import { initializeNative } from './native.js';

function showRuntimeError(error, source = 'runtime') {
  const message = error instanceof Error ? error.message : String(error ?? 'Unknown error');
  window.__gerehRuntimeError = { source, message, stack: error instanceof Error ? error.stack : '' };
  console.error('[Gereh runtime]', source, error);

  let panel = document.getElementById('gereh-runtime-error');
  if (!panel) {
    panel = document.createElement('section');
    panel.id = 'gereh-runtime-error';
    panel.setAttribute('role', 'alert');
    panel.style.cssText = [
      'position:fixed',
      'z-index:99999',
      'inset:auto 12px 12px',
      'max-height:40vh',
      'overflow:auto',
      'padding:14px 16px',
      'border:1px solid #d97757',
      'border-radius:14px',
      'background:#241b20',
      'color:#fff4ed',
      'font:14px/1.7 system-ui,sans-serif',
      'direction:rtl',
      'text-align:right',
      'box-shadow:0 12px 36px rgba(0,0,0,.4)',
    ].join(';');
    document.body.appendChild(panel);
  }
  panel.textContent = `خطای اجرای برنامه · ${source}: ${message}`;
}

window.addEventListener('error', (event) => {
  showRuntimeError(event.error || event.message, 'window-error');
});
window.addEventListener('unhandledrejection', (event) => {
  showRuntimeError(event.reason, 'unhandled-rejection');
});

let app;
try {
  app = createApp();
  window.__gereh = app;
  window.__gerehBootStatus = 'ready';
  initializeNative(app).catch((error) => showRuntimeError(error, 'native-init'));
} catch (error) {
  window.__gerehBootStatus = 'failed';
  showRuntimeError(error, 'app-boot');
}

export { app };

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

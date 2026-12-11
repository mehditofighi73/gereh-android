import '@fontsource/vazirmatn/400.css';
import '@fontsource/vazirmatn/500.css';
import '@fontsource/vazirmatn/700.css';
import { createApp } from './app.js';
import { initializeNative } from './native.js';

function reportBootError(error, source) {
  const message = error instanceof Error ? error.message : String(error ?? 'Unknown error');
  console.error(`[Gereh] ${source}`, error);
  window.__gerehBootError = { source, message, stack: error instanceof Error ? error.stack : '' };
  const show = () => {
    let panel = document.getElementById('gereh-boot-error');
    if (!panel) {
      panel = document.createElement('section');
      panel.id = 'gereh-boot-error';
      panel.setAttribute('role', 'alert');
      panel.style.cssText = 'position:fixed;z-index:99999;inset:auto 12px 12px;padding:14px;border-radius:12px;background:#351d25;color:#fff;font:14px/1.6 system-ui;direction:rtl;text-align:right;max-height:35vh;overflow:auto';
      document.body.appendChild(panel);
    }
    panel.textContent = `خطای اجرای گره (${source}): ${message}`;
  };
  if (document.body) show();
  else document.addEventListener('DOMContentLoaded', show, { once: true });
}

window.addEventListener('error', (event) => reportBootError(event.error || event.message, 'runtime'));
window.addEventListener('unhandledrejection', (event) => reportBootError(event.reason, 'promise'));

let app;
try {
  app = createApp();
  window.__gereh = app;
  window.__gerehBootStatus = 'ready';
  initializeNative(app).catch((error) => reportBootError(error, 'native-init'));
} catch (error) {
  window.__gerehBootStatus = 'failed';
  reportBootError(error, 'app-boot');
}

export { app };

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

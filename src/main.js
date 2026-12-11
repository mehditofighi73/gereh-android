import '@fontsource/vazirmatn/400.css';
import '@fontsource/vazirmatn/500.css';
import '@fontsource/vazirmatn/700.css';
import { createApp } from './app.js';
import { initializeNative, isNative } from './native.js';

const app = createApp();

// Keep the console hook out of production builds.
if (import.meta.env.DEV) {
  window.__gereh = app;
} else if ('__gereh' in window) {
  delete window.__gereh;
}

initializeNative(app).catch(() => {});
export { app };

// Capacitor's Android WebView also uses HTTPS, so protocol checks alone
// are insufficient: service workers are intentionally web/PWA-only.
if (!isNative() && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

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

// Android WebView may retain a service worker from an earlier app build.
// Remove that registration and its shell cache; PWA caching is web-only.
if (isNative() && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations()
    .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
    .catch(() => {});
  if ('caches' in window) {
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith('gereh-shell-')).map((key) => caches.delete(key))
      ))
      .catch(() => {});
  }
} else if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

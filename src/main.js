import '@fontsource/vazirmatn/400.css';
import '@fontsource/vazirmatn/500.css';
import '@fontsource/vazirmatn/700.css';
import { Capacitor } from '@capacitor/core';
import { createApp } from './app.js';
import { initializeNative } from './native.js';
import { shouldRegisterServiceWorker } from './platform.js';

const app = createApp();
if (import.meta.env.DEV) window.__gereh = app;
initializeNative(app).catch(() => {});
export { app };

// Capacitor serves the bundled app from https://localhost. Do not register a
// PWA service worker in the native WebView; native updates arrive with the APK.
if (
  'serviceWorker' in navigator
  && shouldRegisterServiceWorker({
    isNative: Capacitor.isNativePlatform(),
    protocol: location.protocol,
  })
) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

import '@fontsource/vazirmatn/400.css';
import '@fontsource/vazirmatn/500.css';
import '@fontsource/vazirmatn/700.css';
import { createApp } from './app.js';
import { initializeNative, isNative } from './native.js';

const app = createApp();
if (import.meta.env.DEV) window.__gereh = app;
initializeNative(app).catch(() => {});
export { app };

if (!isNative() && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

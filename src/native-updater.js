import { registerPlugin } from '@capacitor/core';

/**
 * Native updater plugin bridge (GitHub build only). Kept in its own module
 * so the F-Droid build can stub it out entirely; see vite.config.js.
 */
export const GerehUpdater = registerPlugin('GerehUpdater');

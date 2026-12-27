/**
 * F-Droid stub for src/native-updater.js: no plugin is registered and every
 * method is an inert async no-op, so no updater bridge exists in the bundle.
 */
export const GerehUpdater = new Proxy({}, {
  get: () => async () => ({}),
});

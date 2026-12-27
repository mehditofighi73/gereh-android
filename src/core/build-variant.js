/**
 * Build variant flag.
 *
 * The GitHub build ships the in-app updater (background release checks,
 * parallel APK download, install prompt). The F-Droid build must not: F-Droid
 * delivers updates itself, and an app downloading/installing APKs from GitHub
 * is not acceptable there. Building with `GEREH_FDROID=1` flips this flag via
 * the Vite `define` in vite.config.js; the native side is handled by
 * scripts/patch-android-updater.mjs reading the same environment variable.
 * Default (unset) keeps the GitHub behaviour unchanged.
 */
export const FDROID_BUILD =
  typeof __GEREH_FDROID__ !== 'undefined' && __GEREH_FDROID__ === true;

export const UPDATER_ENABLED = !FDROID_BUILD;

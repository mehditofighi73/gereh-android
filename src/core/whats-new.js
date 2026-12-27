import { compareVersions, isValidVersion } from './version-compare.js';

/**
 * «چه‌خبر؟» release notes. Kept separate from update-policy.js so the
 * F-Droid build (which stubs the updater modules out) still shows them.
 */

/**
 * Per-version «چه‌خبر؟» notes. The newest applicable unseen entry wins, so
 * upgrading straight from an old version to the current one shows the
 * current notes rather than stale bullets from an intermediate release.
 */
export const WHATS_NEW_ENTRIES = Object.freeze([
  Object.freeze({
    version: '2.8.1',
    itemKeys: Object.freeze([
      'whatsnew281.item1',
    ]),
  }),
  Object.freeze({
    version: '2.8.0',
    itemKeys: Object.freeze([
      'whatsnew280.item1',
      'whatsnew280.item2',
    ]),
  }),
  Object.freeze({
    version: '2.7.0',
    itemKeys: Object.freeze([
      'whatsnew270.item1',
      'whatsnew270.item2',
      'whatsnew270.item3',
      'whatsnew270.item4',
    ]),
  }),
  Object.freeze({
    version: '2.6.0',
    itemKeys: Object.freeze([
      'whatsnew260.item1',
      'whatsnew260.item2',
      'whatsnew260.item3',
      'whatsnew260.item4',
    ]),
  }),
  Object.freeze({
    version: '2.5.0',
    itemKeys: Object.freeze([
      'whatsnew250.item1',
      'whatsnew250.item2',
      'whatsnew250.item3',
      'whatsnew250.item4',
    ]),
  }),
  Object.freeze({
    version: '2.4.2',
    itemKeys: Object.freeze([
      'whatsnew242.item1',
      'whatsnew242.item2',
    ]),
  }),
  Object.freeze({
    version: '2.4.1',
    itemKeys: Object.freeze([
      'whatsnew241.item1',
      'whatsnew241.item2',
      'whatsnew241.item3',
    ]),
  }),
  Object.freeze({
    version: '2.4.0',
    itemKeys: Object.freeze([
      'whatsnew.item1',
      'whatsnew.item2',
      'whatsnew.item3',
    ]),
  }),
]);

export function selectWhatsNew({
  lastSeenVersion = null,
  currentVersion,
  hasExistingData = false,
  entries = WHATS_NEW_ENTRIES,
} = {}) {
  if (!isValidVersion(currentVersion)) return null;
  if (!isValidVersion(lastSeenVersion) && !hasExistingData) return null;
  const applicable = entries
    .filter((entry) => isValidVersion(entry?.version)
      && compareVersions(entry.version, currentVersion) <= 0
      && (!isValidVersion(lastSeenVersion)
        || compareVersions(lastSeenVersion, entry.version) < 0))
    .sort((a, b) => compareVersions(b.version, a.version));
  return applicable[0] || null;
}

/**
 * Whether the «چه‌خبر؟» sheet should be shown once for `currentVersion`.
 *
 * - Fresh install (no last-seen version, no existing player data): never;
 *   the tutorial owns the first run.
 * - Upgrade from a build that predates last-seen tracking (no last-seen
 *   version but existing player data): show the newest applicable notes.
 * - Recorded last-seen version older than an applicable entry: show it.
 * - Same or newer last-seen version: never again.
 */
export function shouldShowWhatsNew(options = {}) {
  return selectWhatsNew(options) !== null;
}

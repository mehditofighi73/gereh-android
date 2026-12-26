import { compareVersions } from './release-update.js';

/**
 * Pure decision logic for the automatic update system.
 *
 * Everything here is deterministic and clock-injected so the foreground
 * check (app.js), the settings UI and the tests all share one policy.
 * The native WorkManager worker mirrors the same intervals natively.
 */

export const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const UPDATE_REMIND_INTERVAL_MS = 3 * 24 * 60 * 60 * 1000;
export const UPDATE_SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

const VERSION_PATTERN = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(alpha|beta|rc)\.(0|[1-9]\d*))?$/;

export function isValidVersion(value) {
  return typeof value === 'string' && VERSION_PATTERN.test(value);
}

/**
 * Decide whether an automatic (non-user-initiated) update check may run.
 * Manual checks pass `force: true` and always run.
 */
export function shouldCheckNow({ now, lastCheckAt = 0, enabled = true, force = false } = {}) {
  if (force) return true;
  if (!enabled) return false;
  const at = Number(now);
  if (!Number.isFinite(at)) return false;
  const last = Number(lastCheckAt);
  if (!Number.isFinite(last) || last <= 0) return true;
  // A clock that moved backwards must not suppress checks forever.
  if (last > at) return true;
  return at - last >= UPDATE_CHECK_INTERVAL_MS;
}

export function isSnoozed({ now, version, snoozedVersion = null, snoozedUntil = 0 } = {}) {
  if (!version || snoozedVersion !== version) return false;
  const until = Number(snoozedUntil);
  const at = Number(now);
  return Number.isFinite(until) && Number.isFinite(at) && at < until;
}

/**
 * Whether a system notification for `version` is due: once when the version
 * is first seen, then at most one reminder per remind interval.
 */
export function shouldNotify({ now, version, lastNotifiedVersion = null, lastNotifiedAt = 0 } = {}) {
  if (!version) return false;
  if (lastNotifiedVersion !== version) return true;
  const at = Number(now);
  const last = Number(lastNotifiedAt);
  if (!Number.isFinite(at) || !Number.isFinite(last) || last <= 0) return true;
  if (last > at) return false;
  return at - last >= UPDATE_REMIND_INTERVAL_MS;
}

/**
 * Central decision for a detected release.
 *
 * Returns one of these actions:
 * - 'current'      installed version is up to date (or data is unusable)
 * - 'snoozed'      user pressed «بعداً» for this version recently
 * - 'downloading'  a download for this version is already in flight
 * - 'ready'        verified APK is on disk, waiting for the install tap
 * - 'failed'       the last download failed; offer a retry
 * - 'download'     start the automatic download now
 * - 'wait-metered' update exists but auto-download waits for unmetered data
 * - 'notify'       update exists; only notify / show the banner
 */
export function decideUpdateAction({
  now = Date.now(),
  currentVersion,
  latestVersion,
  autoDownload = true,
  allowMetered = false,
  metered = false,
  snoozedVersion = null,
  snoozedUntil = 0,
  lastNotifiedVersion = null,
  lastNotifiedAt = 0,
  downloadState = 'none',
} = {}) {
  const base = { action: 'current', notify: false, download: false, showBanner: false };
  if (!isValidVersion(currentVersion) || !isValidVersion(latestVersion)) return base;
  if (compareVersions(currentVersion, latestVersion) >= 0) return base;

  if (downloadState === 'ready') {
    return { action: 'ready', notify: false, download: false, showBanner: true };
  }
  if (downloadState === 'downloading' || downloadState === 'paused' || downloadState === 'verifying') {
    return { action: 'downloading', notify: false, download: false, showBanner: true };
  }
  if (isSnoozed({ now, version: latestVersion, snoozedVersion, snoozedUntil })) {
    return { action: 'snoozed', notify: false, download: false, showBanner: false };
  }

  const notify = shouldNotify({ now, version: latestVersion, lastNotifiedVersion, lastNotifiedAt });
  if (downloadState === 'failed') {
    return { action: 'failed', notify, download: false, showBanner: true };
  }
  if (autoDownload && (!metered || allowMetered)) {
    return { action: 'download', notify, download: true, showBanner: true };
  }
  if (autoDownload && metered && !allowMetered) {
    return { action: 'wait-metered', notify, download: false, showBanner: true };
  }
  return { action: 'notify', notify, download: false, showBanner: true };
}

/**
 * Whether the «چه‌خبر؟» sheet should be shown once for `currentVersion`.
 *
 * - Fresh install (no last-seen version, no existing player data): never;
 *   the tutorial owns the first run.
 * - Upgrade from a build that predates last-seen tracking (no last-seen
 *   version but existing player data): show once.
 * - Recorded last-seen version older than current: show once.
 * - Same or newer last-seen version: never again.
 */
export function shouldShowWhatsNew({ lastSeenVersion = null, currentVersion, hasExistingData = false } = {}) {
  if (!isValidVersion(currentVersion)) return false;
  if (!isValidVersion(lastSeenVersion)) return Boolean(hasExistingData);
  return compareVersions(lastSeenVersion, currentVersion) < 0;
}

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
export const UPDATE_CHECK_FAILURE_BACKOFF_MS = 30 * 60 * 1000;
export const UPDATE_DOWNLOAD_MAX_AUTO_RETRIES = 3;

const VERSION_PATTERN = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(alpha|beta|rc)\.(0|[1-9]\d*))?$/;

export function isValidVersion(value) {
  return typeof value === 'string' && VERSION_PATTERN.test(value);
}

/**
 * Decide whether an automatic (non-user-initiated) update check may run.
 * Manual checks pass `force: true` and always run.
 */
export function shouldCheckNow({
  now,
  lastCheckAt = 0,
  lastFailureAt = 0,
  enabled = true,
  force = false,
} = {}) {
  if (force) return true;
  if (!enabled) return false;
  const at = Number(now);
  if (!Number.isFinite(at)) return false;
  const last = Number(lastCheckAt);
  const failedAt = Number(lastFailureAt);
  // A failed automatic check gets a short retry backoff of its own. It must
  // never masquerade as a successful check and suppress retries for the
  // full six-hour interval.
  if (Number.isFinite(failedAt) && failedAt > 0 && failedAt <= at
      && (!Number.isFinite(last) || failedAt > last)
      && at - failedAt < UPDATE_CHECK_FAILURE_BACKOFF_MS) {
    return false;
  }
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
 * - 'verify-pending' APK downloaded; checksum verification needs a retry
 * - 'retry-waiting' a bounded automatic download retry is scheduled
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
  if (downloadState === 'verify-pending') {
    return { action: 'verify-pending', notify: false, download: false, showBanner: true };
  }
  if (downloadState === 'downloading' || downloadState === 'paused' || downloadState === 'verifying') {
    return { action: 'downloading', notify: false, download: false, showBanner: true };
  }
  if (isSnoozed({ now, version: latestVersion, snoozedVersion, snoozedUntil })) {
    return { action: 'snoozed', notify: false, download: false, showBanner: false };
  }
  if (downloadState === 'retry-waiting') {
    return { action: 'retry-waiting', notify: false, download: false, showBanner: true };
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
 * DownloadManager failure classification.
 *
 * COLUMN_REASON is either an ERROR_* constant (1000-series) or the HTTP
 * status code for an unhandled HTTP response. Only failures that can
 * plausibly heal by themselves are eligible for bounded automatic retry;
 * waiting/paused states are not failures at all and never reach here.
 */
export const DOWNLOAD_ERROR = Object.freeze({
  UNKNOWN: 1000,
  FILE_ERROR: 1001,
  UNHANDLED_HTTP_CODE: 1002,
  HTTP_DATA_ERROR: 1003,
  TOO_MANY_REDIRECTS: 1004,
  INSUFFICIENT_SPACE: 1005,
  DEVICE_NOT_FOUND: 1006,
  CANNOT_RESUME: 1007,
  FILE_ALREADY_EXISTS: 1008,
});

export function classifyDownloadFailure(reason) {
  const code = Number(reason);
  if (code >= 500 && code <= 599) return { transient: true, kind: 'http-server', reason: code };
  if (code >= 400 && code <= 499) return { transient: false, kind: 'http-client', reason: code };
  switch (code) {
    case DOWNLOAD_ERROR.HTTP_DATA_ERROR:
      return { transient: true, kind: 'http-data', reason: code };
    case DOWNLOAD_ERROR.CANNOT_RESUME:
      return { transient: true, kind: 'cannot-resume', reason: code };
    case DOWNLOAD_ERROR.UNKNOWN:
      return { transient: true, kind: 'unknown', reason: code };
    case DOWNLOAD_ERROR.INSUFFICIENT_SPACE:
      return { transient: false, kind: 'insufficient-space', reason: code };
    case DOWNLOAD_ERROR.DEVICE_NOT_FOUND:
      return { transient: false, kind: 'device-not-found', reason: code };
    case DOWNLOAD_ERROR.FILE_ALREADY_EXISTS:
      return { transient: false, kind: 'file-exists', reason: code };
    case DOWNLOAD_ERROR.FILE_ERROR:
      return { transient: false, kind: 'file-error', reason: code };
    case DOWNLOAD_ERROR.TOO_MANY_REDIRECTS:
      return { transient: false, kind: 'too-many-redirects', reason: code };
    case DOWNLOAD_ERROR.UNHANDLED_HTTP_CODE:
      // Without a concrete 5xx status this is not safe to retry blindly.
      return { transient: false, kind: 'unhandled-http', reason: code };
    default:
      return { transient: false, kind: 'unknown', reason: Number.isFinite(code) ? code : null };
  }
}

export function decideDownloadRetry({
  reason,
  attempt = 0,
  maxAttempts = UPDATE_DOWNLOAD_MAX_AUTO_RETRIES,
} = {}) {
  const classification = classifyDownloadFailure(reason);
  const used = Math.max(0, Math.floor(Number(attempt) || 0));
  const limit = Math.max(0, Math.floor(Number(maxAttempts) || 0));
  const exhausted = classification.transient && used >= limit;
  return {
    ...classification,
    attempt: used,
    maxAttempts: limit,
    exhausted,
    retry: classification.transient && !exhausted,
  };
}

/** DownloadManager PAUSED_* reason codes, as stable UI kinds. */
export function pausedReasonKind(reason) {
  switch (Number(reason)) {
    case 1: return 'waiting-retry';
    case 2: return 'waiting-network';
    case 3: return 'queued-wifi';
    default: return 'paused';
  }
}

/**
 * Normalise a native checksum-verification result to a tri-state outcome.
 * Older native builds only returned `valid`; treat that as before.
 */
export function normalizeVerificationOutcome(result) {
  const outcome = result?.outcome || result?.status;
  if (outcome === 'valid' || outcome === 'mismatch' || outcome === 'transient') {
    return outcome;
  }
  if (outcome === 'transient-error' || outcome === 'verify-pending') return 'transient';
  return result?.valid ? 'valid' : 'mismatch';
}

/**
 * Whether an existing DownloadManager entry may be reused for a request.
 * A different version, a failed entry, or a completed file whose checksum
 * already mismatched must never be reused; a completed-but-unverified file
 * is reused for re-verification instead of being downloaded again.
 */
export function canReuseDownload({
  requestedVersion,
  downloadVersion,
  status,
  state = 'none',
} = {}) {
  if (!requestedVersion || requestedVersion !== downloadVersion) return false;
  if (state === 'failed' && status === 'successful') return false;
  return ['pending', 'running', 'paused', 'successful'].includes(status);
}

/**
 * Per-version «چه‌خبر؟» notes. The newest applicable unseen entry wins, so
 * upgrading straight from an old version to the current one shows the
 * current notes rather than stale bullets from an intermediate release.
 */
export const WHATS_NEW_ENTRIES = Object.freeze([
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

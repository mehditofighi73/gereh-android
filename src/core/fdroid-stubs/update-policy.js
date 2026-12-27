/**
 * F-Droid stub for src/core/update-policy.js (see release-update.js stub).
 * «چه‌خبر؟» is not updater logic, so it is re-exported from the real
 * whats-new module and keeps working in the F-Droid build.
 */
export { isValidVersion } from '../version-compare.js';
export { WHATS_NEW_ENTRIES, selectWhatsNew, shouldShowWhatsNew } from '../whats-new.js';

export const UPDATE_CHECK_INTERVAL_MS = 0;
export const UPDATE_REMIND_INTERVAL_MS = 0;
export const UPDATE_SNOOZE_MS = 0;
export const UPDATE_CHECK_FAILURE_BACKOFF_MS = 0;
export const UPDATE_DOWNLOAD_MAX_AUTO_RETRIES = 0;

export function shouldCheckNow() {
  return false;
}

export function isSnoozed() {
  return false;
}

export function shouldNotify() {
  return false;
}

export function decideUpdateAction() {
  return { action: 'current', notify: false, download: false, showBanner: false };
}

export const DOWNLOAD_ERROR = Object.freeze({});

export function classifyDownloadFailure(reason) {
  const code = Number(reason);
  return { transient: false, kind: 'unknown', reason: Number.isFinite(code) ? code : null };
}

export function decideDownloadRetry({ reason, attempt = 0, maxAttempts = 0 } = {}) {
  return {
    ...classifyDownloadFailure(reason),
    attempt: Math.max(0, Math.floor(Number(attempt) || 0)),
    maxAttempts: Math.max(0, Math.floor(Number(maxAttempts) || 0)),
    exhausted: false,
    retry: false,
  };
}

export function pausedReasonKind() {
  return 'paused';
}

export function normalizeVerificationOutcome() {
  return 'mismatch';
}

export function canReuseDownload() {
  return false;
}

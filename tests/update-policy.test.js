import test from 'node:test';
import assert from 'node:assert/strict';
import {
  shouldCheckNow,
  decideUpdateAction,
  shouldShowWhatsNew,
  selectWhatsNew,
  classifyDownloadFailure,
  decideDownloadRetry,
  normalizeVerificationOutcome,
  pausedReasonKind,
  canReuseDownload,
  UPDATE_CHECK_INTERVAL_MS,
  UPDATE_CHECK_FAILURE_BACKOFF_MS,
  UPDATE_REMIND_INTERVAL_MS,
  UPDATE_SNOOZE_MS,
} from '../src/core/update-policy.js';
import { downloadProgressDetails, formatDownloadSizes } from '../src/core/download-progress.js';
import { releaseNotesExcerpt } from '../src/core/release-update.js';

const NOW = 1_800_000_000_000;
const base = { now: NOW, currentVersion: '2.4.0', latestVersion: '2.5.0' };

test('automatic checks are throttled to the check interval', () => {
  assert.equal(shouldCheckNow({ now: NOW, lastCheckAt: 0 }), true);
  assert.equal(shouldCheckNow({ now: NOW, lastCheckAt: NOW - UPDATE_CHECK_INTERVAL_MS + 1 }), false);
  assert.equal(shouldCheckNow({ now: NOW, lastCheckAt: NOW - UPDATE_CHECK_INTERVAL_MS }), true);
  assert.equal(shouldCheckNow({ now: NOW, lastCheckAt: 0, enabled: false }), false);
  assert.equal(shouldCheckNow({ now: NOW, lastCheckAt: NOW, enabled: false, force: true }), true);
  // Clock moved backwards: do not suppress checks forever.
  assert.equal(shouldCheckNow({ now: NOW, lastCheckAt: NOW + UPDATE_CHECK_INTERVAL_MS }), true);
});

test('unmetered auto-download starts immediately and notifies once', () => {
  const first = decideUpdateAction({ ...base, metered: false });
  assert.deepEqual(first, { action: 'download', notify: true, download: true, showBanner: true });

  const reminded = decideUpdateAction({
    ...base,
    metered: false,
    autoDownload: false,
    lastNotifiedVersion: '2.5.0',
    lastNotifiedAt: NOW - UPDATE_REMIND_INTERVAL_MS + 1,
  });
  assert.equal(reminded.action, 'notify');
  assert.equal(reminded.notify, false);

  const reminderDue = decideUpdateAction({
    ...base,
    metered: false,
    autoDownload: false,
    lastNotifiedVersion: '2.5.0',
    lastNotifiedAt: NOW - UPDATE_REMIND_INTERVAL_MS,
  });
  assert.equal(reminderDue.notify, true);
});

test('metered networks wait unless the user allowed mobile-data downloads', () => {
  const waiting = decideUpdateAction({ ...base, metered: true });
  assert.deepEqual(waiting, { action: 'wait-metered', notify: true, download: false, showBanner: true });

  const allowed = decideUpdateAction({ ...base, metered: true, allowMetered: true });
  assert.equal(allowed.action, 'download');
  assert.equal(allowed.download, true);

  const manualOnly = decideUpdateAction({ ...base, metered: false, autoDownload: false });
  assert.equal(manualOnly.action, 'notify');
  assert.equal(manualOnly.download, false);
});

test('snooze hides the banner and blocks auto actions for that version only', () => {
  const snoozed = decideUpdateAction({
    ...base,
    snoozedVersion: '2.5.0',
    snoozedUntil: NOW + UPDATE_SNOOZE_MS,
  });
  assert.deepEqual(snoozed, { action: 'snoozed', notify: false, download: false, showBanner: false });

  const expired = decideUpdateAction({
    ...base,
    snoozedVersion: '2.5.0',
    snoozedUntil: NOW - 1,
  });
  assert.equal(expired.action, 'download');

  const otherVersion = decideUpdateAction({
    ...base,
    snoozedVersion: '2.4.1',
    snoozedUntil: NOW + UPDATE_SNOOZE_MS,
  });
  assert.equal(otherVersion.action, 'download');
});

test('download states win over snooze and current versions stay quiet', () => {
  assert.equal(decideUpdateAction({ ...base, downloadState: 'ready' }).action, 'ready');
  assert.equal(decideUpdateAction({ ...base, downloadState: 'downloading' }).action, 'downloading');
  assert.equal(decideUpdateAction({ ...base, downloadState: 'paused' }).action, 'downloading');
  assert.equal(decideUpdateAction({ ...base, downloadState: 'verifying' }).action, 'downloading');
  assert.equal(decideUpdateAction({ ...base, downloadState: 'failed' }).action, 'failed');
  assert.equal(
    decideUpdateAction({ ...base, latestVersion: '2.4.0', downloadState: 'ready' }).action,
    'current',
  );
  assert.equal(decideUpdateAction({ ...base, latestVersion: 'not-a-version' }).action, 'current');
  assert.equal(decideUpdateAction({ ...base, latestVersion: null }).showBanner, false);
});

test("what's-new shows once after an upgrade, never on fresh install", () => {
  assert.equal(shouldShowWhatsNew({ lastSeenVersion: null, currentVersion: '2.4.0', hasExistingData: false }), false);
  assert.equal(shouldShowWhatsNew({ lastSeenVersion: null, currentVersion: '2.4.0', hasExistingData: true }), true);
  assert.equal(shouldShowWhatsNew({ lastSeenVersion: '2.3.0', currentVersion: '2.4.0', hasExistingData: true }), true);
  assert.equal(shouldShowWhatsNew({ lastSeenVersion: '2.4.0', currentVersion: '2.4.0', hasExistingData: true }), false);
  assert.equal(shouldShowWhatsNew({ lastSeenVersion: '2.5.0', currentVersion: '2.4.0', hasExistingData: true }), false);
  assert.equal(shouldShowWhatsNew({ lastSeenVersion: 'junk', currentVersion: '2.4.0', hasExistingData: false }), false);
});

test('progress details expose percentage and sizes for the banner', () => {
  assert.deepEqual(
    downloadProgressDetails({ status: 'running', downloadedBytes: 50, totalBytes: 200 }),
    { status: 'running', downloadedBytes: 50, totalBytes: 200, percentage: 25 },
  );
  assert.equal(
    downloadProgressDetails({ status: 'running', downloadedBytes: 50, totalBytes: -1 }).percentage,
    null,
  );
  const translate = (key, values = {}) => key + ':' + Object.values(values).join('/');
  assert.equal(
    formatDownloadSizes(
      { downloadedBytes: 1.5 * 1024 * 1024, totalBytes: 4 * 1024 * 1024 },
      translate,
    ),
    'update.sizes:1.5/4.0',
  );
  assert.equal(formatDownloadSizes({ downloadedBytes: 0, totalBytes: -1 }, translate), '');
});

test('release notes excerpt strips markdown and truncates', () => {
  const excerpt = releaseNotesExcerpt({
    body: "## What's new\n\n- **Auto** updates with [details](https://example.com)\n- `code` note",
  });
  assert.equal(excerpt, "What's new Auto updates with details code note");
  assert.equal(releaseNotesExcerpt({ body: '' }), '');
  assert.equal(releaseNotesExcerpt(null), '');
  const long = releaseNotesExcerpt({ body: 'word '.repeat(100) }, 40);
  assert.ok(long.length <= 41 && long.endsWith('…'));
});


test('a failed automatic check retries after the short failure backoff, not six hours', () => {
  const failedAt = NOW - UPDATE_CHECK_INTERVAL_MS;
  assert.equal(shouldCheckNow({
    now: NOW,
    lastCheckAt: failedAt - UPDATE_CHECK_INTERVAL_MS,
    lastFailureAt: NOW - UPDATE_CHECK_FAILURE_BACKOFF_MS + 1,
  }), false);
  assert.equal(shouldCheckNow({
    now: NOW,
    lastCheckAt: failedAt - UPDATE_CHECK_INTERVAL_MS,
    lastFailureAt: NOW - UPDATE_CHECK_FAILURE_BACKOFF_MS,
  }), true);
  // A later successful check supersedes an older failure.
  assert.equal(shouldCheckNow({
    now: NOW,
    lastCheckAt: NOW,
    lastFailureAt: NOW - 1,
  }), false);
});

test('verify-pending and retry-waiting are first-class update states', () => {
  assert.equal(decideUpdateAction({ ...base, downloadState: 'verify-pending' }).action, 'verify-pending');
  assert.equal(decideUpdateAction({ ...base, downloadState: 'retry-waiting' }).action, 'retry-waiting');
  // Snooze hides a scheduled retry reminder, but a downloaded file that
  // only needs re-verification stays visible.
  assert.equal(decideUpdateAction({
    ...base,
    downloadState: 'retry-waiting',
    snoozedVersion: '2.5.0',
    snoozedUntil: NOW + UPDATE_SNOOZE_MS,
  }).action, 'snoozed');
  assert.equal(decideUpdateAction({
    ...base,
    downloadState: 'verify-pending',
    snoozedVersion: '2.5.0',
    snoozedUntil: NOW + UPDATE_SNOOZE_MS,
  }).action, 'verify-pending');
});

test('download failures classify transient vs permanent and bound automatic retries', () => {
  assert.deepEqual(classifyDownloadFailure(1003), { transient: true, kind: 'http-data', reason: 1003 });
  assert.equal(classifyDownloadFailure(1007).transient, true);
  assert.equal(classifyDownloadFailure(503).transient, true);
  assert.equal(classifyDownloadFailure(404).transient, false);
  assert.equal(classifyDownloadFailure(1005).kind, 'insufficient-space');
  assert.equal(classifyDownloadFailure(1006).transient, false);
  assert.equal(classifyDownloadFailure(1008).transient, false);
  assert.equal(decideDownloadRetry({ reason: 1003, attempt: 0 }).retry, true);
  assert.equal(decideDownloadRetry({ reason: 1003, attempt: 2 }).retry, true);
  const exhausted = decideDownloadRetry({ reason: 1003, attempt: 3 });
  assert.equal(exhausted.retry, false);
  assert.equal(exhausted.exhausted, true);
  assert.equal(decideDownloadRetry({ reason: 1005, attempt: 0 }).retry, false);
});

test('paused reasons and verification outcomes normalise for the UI', () => {
  assert.equal(pausedReasonKind(2), 'waiting-network');
  assert.equal(pausedReasonKind(1), 'waiting-retry');
  assert.equal(pausedReasonKind(3), 'queued-wifi');
  assert.equal(pausedReasonKind(99), 'paused');
  assert.equal(normalizeVerificationOutcome({ outcome: 'valid', valid: true }), 'valid');
  assert.equal(normalizeVerificationOutcome({ outcome: 'mismatch', valid: false }), 'mismatch');
  assert.equal(normalizeVerificationOutcome({ outcome: 'transient', valid: false }), 'transient');
  assert.equal(normalizeVerificationOutcome({ valid: true }), 'valid');
  assert.equal(normalizeVerificationOutcome({ valid: false }), 'mismatch');
});

test('download reuse never crosses versions or resurrects a mismatched file', () => {
  const reuse = (patch) => canReuseDownload({
    requestedVersion: '2.4.1', downloadVersion: '2.4.1', status: 'successful', ...patch,
  });
  assert.equal(reuse({ state: 'verify-pending' }), true);
  assert.equal(reuse({ state: 'ready' }), true);
  assert.equal(reuse({ state: 'failed' }), false);
  assert.equal(reuse({ downloadVersion: '2.4.0', state: 'verify-pending' }), false);
  assert.equal(reuse({ status: 'paused', state: 'downloading' }), true);
  assert.equal(reuse({ status: 'failed', state: 'retry-waiting' }), false);
});

test("what's-new selects the newest applicable unseen entry per version", () => {
  assert.equal(selectWhatsNew({
    lastSeenVersion: '2.4.0', currentVersion: '2.4.1', hasExistingData: true,
  }).version, '2.4.1');
  // Skipping 2.4.0 shows the current notes, not stale intermediate bullets.
  assert.equal(selectWhatsNew({
    lastSeenVersion: '2.3.0', currentVersion: '2.4.1', hasExistingData: true,
  }).version, '2.4.1');
  assert.equal(selectWhatsNew({
    lastSeenVersion: '2.3.0', currentVersion: '2.4.0', hasExistingData: true,
  }).version, '2.4.0');
  assert.equal(selectWhatsNew({
    lastSeenVersion: '2.4.1', currentVersion: '2.4.1', hasExistingData: true,
  }), null);
  assert.equal(selectWhatsNew({
    lastSeenVersion: null, currentVersion: '2.4.1', hasExistingData: false,
  }), null);
  assert.equal(selectWhatsNew({
    lastSeenVersion: null, currentVersion: '2.4.1', hasExistingData: true,
  }).version, '2.4.1');
});

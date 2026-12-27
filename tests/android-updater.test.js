import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { formatDownloadProgress } from '../src/core/download-progress.js';

const source = await readFile(new URL('../scripts/patch-android-updater.mjs', import.meta.url), 'utf8');

test('native updater accepts integer JSON values for DownloadManager IDs', () => {
  assert.match(source, /private long readDownloadId[(]PluginCall call[)]/);
  assert.match(source, /rawId instanceof Number/);
  assert.match(source, /number[.]longValue[(][)]/);
  assert.doesNotMatch(source, /call[.]getLong[(]"downloadId"[)]/);
  assert.equal((source.match(/readDownloadId[(]call[)]/g) || []).length, 4);
});

test('unknown content length never reports a misleading zero-percent download', () => {
  assert.match(source, /if [(]total > 0[)] \{/);
  assert.doesNotMatch(source, /total > 0 \? Math[.]min.*: 0/);
  const translate = (key, values = {}) => key + (values.progress !== undefined ? ':' + values.progress : values.size !== undefined ? ':' + values.size : '');
  assert.equal(formatDownloadProgress({ status: 'running', downloadedBytes: 0, totalBytes: -1 }, translate), 'about.updateStarting');
  assert.equal(formatDownloadProgress({ status: 'running', downloadedBytes: 51200, totalBytes: -1 }, translate), 'about.updateDownloaded:50 KB');
  assert.equal(formatDownloadProgress({ status: 'running', downloadedBytes: 2 * 1024 * 1024, totalBytes: -1 }, translate), 'about.updateDownloaded:2.0 MB');
  assert.equal(formatDownloadProgress({ status: 'running', downloadedBytes: 50, totalBytes: 100 }, translate), 'about.updateProgress:50');
  assert.equal(formatDownloadProgress({ status: 'paused', downloadedBytes: 0, totalBytes: -1 }, translate), 'about.updatePaused');
});


test('native updater persists download state and verifies the exact published checksum', () => {
  assert.match(source, /PREFS = "gereh_updater"/);
  assert.match(source, /putLong\("download_id", id\)/);
  assert.match(source, /getPendingDownload\(PluginCall call\)/);
  assert.match(source, /clearPendingDownload\(PluginCall call\)/);
  assert.match(source, /verifyDownloadedSha256\(PluginCall call\)/);
  assert.match(source, /MessageDigest\.getInstance\("SHA-256"\)/);
  assert.match(source, /expectedChecksumUrl\.equals\(checksumUrl\)/);
  assert.match(source, /downloadManager\(context\)\.remove\(downloadId\)/);
});

test('native updater schedules background checks and posts update notifications', () => {
  // Notification channel + Android 13 permission handling.
  assert.match(source, /CHANNEL_ID = "gereh_updates"/);
  assert.match(source, /به‌روزرسانی گره/);
  assert.match(source, /android\.permission\.POST_NOTIFICATIONS/);
  assert.match(source, /requestNotificationPermission\(PluginCall call\)/);
  assert.match(source, /@PermissionCallback/);
  assert.match(source, /areNotificationsEnabled\(\)/);
  assert.match(source, /FLAG_UPDATE_CURRENT \| PendingIntent\.FLAG_IMMUTABLE/);
  // Dedupe: once per version, then a 3-day reminder.
  assert.match(source, /last_notified_version/);
  assert.match(source, /REMIND_INTERVAL_MS = 3L/);
  // WorkManager periodic check with a network constraint, cancellable.
  assert.match(source, /PeriodicWorkRequest\.Builder\(\s*GerehUpdateWorker\.class, 12, TimeUnit\.HOURS\)/);
  assert.match(source, /setRequiredNetworkType\(NetworkType\.CONNECTED\)/);
  assert.match(source, /enqueueUniquePeriodicWork/);
  assert.match(source, /cancelUniqueWork\(WORK_NAME\)/);
  assert.match(source, /androidx\.work:work-runtime:2\.9\.1/);
  // Preference sync from the web layer drives scheduling.
  assert.match(source, /syncUpdatePreferences\(PluginCall call\)/);
  assert.match(source, /scheduleUpdateChecks\(PluginCall call\)/);
  assert.match(source, /cancelUpdateChecks\(PluginCall call\)/);
  // Notification tap handoff, cold start and onNewIntent.
  assert.match(source, /consumePendingUpdateAction\(PluginCall call\)/);
  assert.match(source, /onNewIntent\(Intent intent\)/);
  assert.match(source, /captureUpdateIntent\(this, getIntent\(\)\)/);
});

test('background worker and receiver strictly validate release data', () => {
  assert.match(source, /class GerehUpdateWorker extends Worker/);
  assert.match(source, /api\.github\.com\/repos\/mehditofighi73\/gereh-android\/releases\/latest/);
  assert.match(source, /optBoolean\("draft", true\)/);
  assert.match(source, /optBoolean\("prerelease", true\)/);
  assert.match(source, /expectedApkUrl\.equals\(url\)/);
  assert.match(source, /expectedChecksumUrl\.equals\(url\)/);
  assert.match(source, /isTrustedApk/);
  assert.match(source, /Result\.retry\(\)/);
  // Metered gate for automatic downloads.
  assert.match(source, /isActiveNetworkMetered\(\)/);
  // Metered rule is the download work's network constraint (parallel
  // downloader), and progress shows in a foreground notification.
  assert.match(source, /scheduleDownloadWork\(context, allowMetered\)/);
  assert.match(source, /downloadProgressNotification/);
  // Download-complete receiver verifies off the main thread before notifying.
  assert.match(source, /class GerehDownloadReceiver extends BroadcastReceiver/);
  assert.match(source, /ACTION_DOWNLOAD_COMPLETE/);
  assert.match(source, /goAsync\(\)/);
  assert.match(source, /android:exported="false"/);
  assert.match(source, /notifyReadyToInstall/);
  assert.match(source, /notifyDownloadFailed/);
});

test('patch script is idempotent for manifest and gradle edits', () => {
  assert.match(source, /if \(!manifest\.includes\(permission\)\)/);
  assert.match(source, /if \(!manifest\.includes\('GerehDownloadReceiver'\)\)/);
  assert.match(source, /androidx\.core:core:\$androidxCoreVersion/);
  for (const file of [
    'MainActivity.java',
    'GerehUpdaterPlugin.java',
    'GerehUpdateManager.java',
    'GerehUpdateWorker.java',
    'GerehUpdateRetryWorker.java',
    'GerehDownloadReceiver.java',
  ]) {
    assert.match(source, new RegExp(file.replace('.', '[.]')));
  }
});


test('checksum verification is tri-state and transient errors keep the APK', () => {
  assert.match(source, /enum VerificationResult/);
  assert.match(source, /TRANSIENT_ERROR/);
  assert.match(source, /recordVerificationTransient/);
  assert.match(source, /"verify-pending"/);
  assert.match(source, /scheduleVerifyRetry\(context\)/);
  assert.match(source, /result\.put\("outcome"/);
  assert.match(source, /result\.put\("valid"/);
  // In-call checksum fetch retries, then background WorkManager retry.
  assert.match(source, /fetchExpectedChecksum/);
  assert.match(source, /for \(int attempt = 0; attempt < 3; attempt\+\+\)/);
  assert.match(source, /VERIFY_RETRY_WORK_NAME/);
  assert.match(source, /ExistingWorkPolicy\.KEEP/);
  // Mismatch (including a checksum naming another file) deletes the APK.
  assert.match(source, /Published checksum names a different APK/);
  assert.match(source, /recordVerificationMismatch/);
});

test('release check and download failures retry only when transient, bounded and deduped', () => {
  assert.match(source, /isTransientHttpStatus/);
  assert.match(source, /status == 403/);
  assert.match(source, /status == 429/);
  assert.match(source, /throw new IOException\(\s*"Transient GitHub release check failure/);
  assert.match(source, /getRunAttemptCount\(\) < 3 \? Result\.retry\(\)/);
  assert.match(source, /isTransientDownloadFailure/);
  assert.match(source, /ERROR_HTTP_DATA_ERROR/);
  assert.match(source, /ERROR_CANNOT_RESUME/);
  assert.match(source, /ERROR_INSUFFICIENT_SPACE/);
  assert.match(source, /MAX_AUTO_DOWNLOAD_RETRIES = 3/);
  assert.match(source, /handleDownloadFailure/);
  assert.match(source, /scheduleDownloadRetry\(context, nextAttempt\)/);
  assert.match(source, /NetworkType\.UNMETERED/);
  assert.match(source, /class GerehUpdateRetryWorker extends Worker/);
  assert.match(source, /RETRY_MODE_VERIFY/);
  assert.match(source, /RETRY_MODE_DOWNLOAD/);
  // Notification dedupe per version/kind/reason and per ready version.
  assert.match(source, /last_failure_notified_key/);
  assert.match(source, /last_ready_notified_version/);
  // Paused reasons reach the UI; paused is never treated as failure.
  assert.match(source, /STATUS_PAUSED\) \{\s*\/\/ Paused reasons/);
});

test('a Wi-Fi-queued download is recognised so an explicit tap can override it', async () => {
  const { isQueuedForWifi } = await import('../src/core/download-progress.js');
  assert.equal(isQueuedForWifi({ status: 'paused', reason: 3 }), true);
  assert.equal(isQueuedForWifi({ status: 'paused', reason: 2 }), false);
  assert.equal(isQueuedForWifi({ status: 'running', reason: 3 }), false);
  assert.equal(isQueuedForWifi(null), false);
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /isQueuedForWifi\(updateState\.progress\)/);
  assert.match(app, /startUpdateDownload\(updateState\.asset, \{ explicit: true \}\)/);
});

test('parallel ranged downloader replaces single-connection DownloadManager', () => {
  // Four ranged connections with persisted segment progress = resume.
  assert.match(source, /class GerehDownloadWorker extends Worker/);
  assert.match(source, /private static final int SEGMENTS = 4/);
  assert.match(source, /setRequestProperty\("Range", range\)/);
  assert.match(source, /"bytes=" \+ offset \+ "-" \+ end/);
  assert.match(source, /download_segments/);
  assert.match(source, /partFile\(context, fileName\)/);
  // Single-stream fallback when the server ignores Range.
  assert.match(source, /probeOrSingleStream/);
  assert.match(source, /if \(code == 200\)/);
  // Foreground progress notification + dataSync service declaration.
  assert.match(source, /setForegroundAsync/);
  assert.match(source, /FOREGROUND_SERVICE_TYPE_DATA_SYNC/);
  assert.match(source, /android\.permission\.FOREGROUND_SERVICE_DATA_SYNC/);
  assert.match(source, /SystemForegroundService/);
  // Metered rule encoded as the work constraint; explicit override resumes.
  assert.match(source, /allowMetered\s*\n?\s*\? NetworkType\.CONNECTED : NetworkType\.UNMETERED/);
  assert.match(source, /Resume the same partial download on mobile data/);
  // Generation guard prevents a cancelled worker overwriting its successor.
  assert.match(source, /download_generation/);
  assert.match(source, /generationCurrent\(\)/);
  // Network loss pauses and retries instead of failing permanently.
  assert.match(source, /PAUSED_WAITING_FOR_NETWORK/);
  // Install + verify read the parallel file through a FileProvider.
  assert.match(source, /class GerehFileProvider extends FileProvider/);
  assert.match(source, /gerehfileprovider/);
  assert.match(source, /new FileInputStream\(apk\)/);
  // No new DownloadManager enqueue path remains for updates.
  assert.doesNotMatch(source, /new DownloadManager\.Request/);
});

test('download speed tracker smooths samples and resets on restart', async () => {
  const { createSpeedTracker, formatDownloadSpeed } = await import('../src/core/download-progress.js');
  const tracker = createSpeedTracker();
  assert.equal(tracker.sample(0, 0), null);
  assert.equal(tracker.sample(1024 * 1024, 1000), 1024 * 1024);
  assert.ok(tracker.sample(3 * 1024 * 1024, 2000) > 1024 * 1024);
  assert.equal(tracker.sample(10, 3000), null); // restart resets
  const t = (key, values) => `${key}:${values.speed}`;
  assert.equal(formatDownloadSpeed(2.5 * 1024 * 1024, t), 'update.speedMb:2.5');
  assert.equal(formatDownloadSpeed(50 * 1024, t), 'update.speedKb:50');
  assert.equal(formatDownloadSpeed(null, t), '');
  assert.equal(formatDownloadSpeed(0, t), '');
});

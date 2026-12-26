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
  assert.equal((source.match(/readDownloadId[(]call[)]/g) || []).length, 3);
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
  assert.match(source, /checksumUrl\.startsWith\(prefix\)/);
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
  assert.match(source, /setAllowedOverMetered\(allowMetered\)/);
  assert.match(source, /VISIBILITY_VISIBLE_NOTIFY_COMPLETED/);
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
    'GerehDownloadReceiver.java',
  ]) {
    assert.match(source, new RegExp(file.replace('.', '[.]')));
  }
});

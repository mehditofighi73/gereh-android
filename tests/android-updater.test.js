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
  assert.match(source, /getSharedPreferences\("gereh_updater"/);
  assert.match(source, /putLong\("download_id", id\)/);
  assert.match(source, /getPendingDownload\(PluginCall call\)/);
  assert.match(source, /clearPendingDownload\(PluginCall call\)/);
  assert.match(source, /verifyDownloadedSha256\(PluginCall call\)/);
  assert.match(source, /MessageDigest\.getInstance\("SHA-256"\)/);
  assert.match(source, /checksumUrl\.startsWith\(prefix\)/);
  assert.match(source, /manager\(\)\.remove\(id\)/);
});

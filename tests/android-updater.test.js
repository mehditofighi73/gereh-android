import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../scripts/patch-android-updater.mjs', import.meta.url), 'utf8');

test('native updater accepts integer JSON values for DownloadManager IDs', () => {
  assert.match(source, /private long readDownloadId\\(PluginCall call\\)/);
  assert.match(source, /rawId instanceof Number/);
  assert.match(source, /number\\.longValue\\(\\)/);
  assert.doesNotMatch(source, /call\\.getLong\\("downloadId"\\)/);
  assert.equal((source.match(/readDownloadId\\(call\\)/g) || []).length, 2);
});

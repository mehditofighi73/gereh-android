import test from 'node:test';
import assert from 'node:assert/strict';
import { backupFileName, downloadTextFile, exportBackupFile, isShareCancelled } from '../src/backup-export.js';

const when = new Date('2026-12-11T10:00:00Z');
const backup = { schema: 1, settings: { lang: 'fa' }, progress: { levels: {}, daily: {} } };

test('backup files are named by date', () => {
  assert.equal(backupFileName(when), 'gereh-backup-2026-12-11.json');
});

test('the native app writes the file and opens the share sheet instead of using a download link', async () => {
  const calls = [];
  const result = await exportBackupFile(backup, {
    native: true,
    now: when,
    shareFile: async (name, text) => calls.push(['share', name, JSON.parse(text)]),
    download: () => calls.push(['download']),
  });
  assert.deepEqual(result, { method: 'share', name: 'gereh-backup-2026-12-11.json' });
  assert.deepEqual(calls, [['share', 'gereh-backup-2026-12-11.json', backup]]);
});

test('the browser keeps the plain download', async () => {
  const calls = [];
  const result = await exportBackupFile(backup, {
    native: false,
    now: when,
    shareFile: async () => calls.push(['share']),
    download: (name, text) => calls.push(['download', name, JSON.parse(text)]),
  });
  assert.equal(result.method, 'download');
  assert.deepEqual(calls, [['download', 'gereh-backup-2026-12-11.json', backup]]);
});

test('share errors are propagated so the app can report them', async () => {
  await assert.rejects(
    exportBackupFile(backup, { native: true, shareFile: async () => { throw new Error('disk full'); }, download() {} }),
    /disk full/,
  );
});

test('dismissing the share sheet is recognised as a cancellation', () => {
  assert.equal(isShareCancelled(new Error('Share canceled')), true);
  assert.equal(isShareCancelled(new Error('Share cancelled by user')), true);
  assert.equal(isShareCancelled(new Error('disk full')), false);
  assert.equal(isShareCancelled(undefined), false);
});

test('downloadTextFile creates, clicks and releases a temporary link', () => {
  const log = [];
  const link = { click: () => log.push(['click', link.href, link.download]) };
  downloadTextFile('a.json', '{"x":1}', {
    documentRef: { createElement: (tag) => (log.push(['create', tag]), link) },
    urlApi: { createObjectURL: () => 'blob:1', revokeObjectURL: (u) => log.push(['revoke', u]) },
    BlobCtor: class { constructor(parts, opts) { log.push(['blob', parts.join(''), opts.type]); } },
  });
  assert.deepEqual(log, [
    ['blob', '{"x":1}', 'application/json'],
    ['create', 'a'],
    ['click', 'blob:1', 'a.json'],
    ['revoke', 'blob:1'],
  ]);
});

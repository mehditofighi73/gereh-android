/**
 * Saving a backup file.
 *
 * Android's WebView cannot save a blob through a hidden download link, so the
 * native app writes the file to the app cache and opens the system share sheet.
 * The browser/PWA keeps the plain download. Everything platform-specific is
 * injected so this can be tested in Node.
 */
export function backupFileName(now = new Date()) {
  return `gereh-backup-${now.toISOString().slice(0, 10)}.json`;
}

export function downloadTextFile(name, text, { documentRef = globalThis.document, urlApi = globalThis.URL, BlobCtor = globalThis.Blob } = {}) {
  const blob = new BlobCtor([text], { type: 'application/json' });
  const url = urlApi.createObjectURL(blob);
  const link = documentRef.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  urlApi.revokeObjectURL(url);
}

export function isShareCancelled(error) {
  return /cancel/i.test(String(error?.message ?? error ?? ''));
}

/**
 * @returns {Promise<{ method: 'share' | 'download', name: string }>}
 */
export async function exportBackupFile(backup, { native, shareFile, download, now = new Date() }) {
  const name = backupFileName(now);
  const text = JSON.stringify(backup, null, 2);
  if (native) {
    await shareFile(name, text);
    return { method: 'share', name };
  }
  download(name, text);
  return { method: 'download', name };
}

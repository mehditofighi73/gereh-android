/** F-Droid stub for src/core/download-progress.js (see release-update.js stub). */

export function isQueuedForWifi() {
  return false;
}

export function formatDownloadProgress() {
  return '';
}

export function downloadProgressDetails(progress) {
  return {
    status: progress?.status || 'pending',
    downloadedBytes: 0,
    totalBytes: null,
    percentage: null,
  };
}

export function formatDownloadSizes() {
  return '';
}

export function createSpeedTracker() {
  return {
    sample() {
      return null;
    },
    reset() {},
  };
}

export function formatDownloadSpeed() {
  return '';
}

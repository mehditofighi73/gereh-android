/** DownloadManager PAUSED_QUEUED_FOR_WIFI: queued, waiting for unmetered. */
export function isQueuedForWifi(progress) {
  return progress?.status === 'paused' && Number(progress?.reason) === 3;
}

export function formatDownloadProgress(progress, t, formatNumber = (value) => String(value)) {
  const downloadedBytes = Math.max(0, Number(progress?.downloadedBytes) || 0);
  const totalBytes = Number(progress?.totalBytes);

  if (Number.isFinite(totalBytes) && totalBytes > 0) {
    const percentage = Math.min(100, Math.floor((downloadedBytes / totalBytes) * 100));
    return t('about.updateProgress', { progress: formatNumber(percentage) });
  }

  if (downloadedBytes > 0) {
    const size = downloadedBytes >= 1024 * 1024
      ? `${formatNumber((downloadedBytes / (1024 * 1024)).toFixed(1))} MB`
      : `${formatNumber(Math.max(1, Math.round(downloadedBytes / 1024)))} KB`;
    return t('about.updateDownloaded', { size });
  }

  if (progress?.status === 'paused') {
    const reason = Number(progress.reason);
    if (reason === 2) return t('about.updateWaitingNetwork');
    if (reason === 1) return t('about.updatePausedRetry');
    if (reason === 3) return t('about.updateQueuedWifi');
    return t('about.updatePaused');
  }
  return t('about.updateStarting');
}

/**
 * Structured progress for the update banner's progress bar.
 * `percentage` is null when the total size is unknown so the UI can show an
 * indeterminate bar instead of a misleading 0%.
 */
export function downloadProgressDetails(progress) {
  const downloadedBytes = Math.max(0, Number(progress?.downloadedBytes) || 0);
  const totalBytes = Number(progress?.totalBytes);
  const hasTotal = Number.isFinite(totalBytes) && totalBytes > 0;
  return {
    status: progress?.status || 'pending',
    downloadedBytes,
    totalBytes: hasTotal ? totalBytes : null,
    percentage: hasTotal
      ? Math.min(100, Math.floor((downloadedBytes / totalBytes) * 100))
      : null,
  };
}

function formatMegabytes(bytes, formatNumber) {
  return formatNumber((bytes / (1024 * 1024)).toFixed(1));
}

/** "۱٫۲ از ۳٫۸ مگابایت" style size line for the banner, via i18n keys. */
export function formatDownloadSizes(progress, t, formatNumber = (value) => String(value)) {
  const details = downloadProgressDetails(progress);
  if (details.totalBytes) {
    return t('update.sizes', {
      downloaded: formatMegabytes(details.downloadedBytes, formatNumber),
      total: formatMegabytes(details.totalBytes, formatNumber),
    });
  }
  if (details.downloadedBytes > 0) {
    return t('update.sizeDownloaded', {
      downloaded: formatMegabytes(details.downloadedBytes, formatNumber),
    });
  }
  return '';
}

/**
 * Smoothed download speed from successive byte-count samples.
 * Returns bytes/sec (EMA) or null until two usable samples exist.
 * A decreasing byte count (restart) resets the tracker.
 */
export function createSpeedTracker() {
  let lastBytes = null;
  let lastAt = null;
  let speed = null;
  return {
    sample(downloadedBytes, nowMs) {
      const bytes = Math.max(0, Number(downloadedBytes) || 0);
      if (lastBytes === null || bytes < lastBytes) {
        lastBytes = bytes;
        lastAt = nowMs;
        speed = null;
        return speed;
      }
      const dt = (nowMs - lastAt) / 1000;
      if (dt >= 0.5) {
        const instant = (bytes - lastBytes) / dt;
        speed = speed === null ? instant : speed * 0.6 + instant * 0.4;
        lastBytes = bytes;
        lastAt = nowMs;
      }
      return speed;
    },
    reset() {
      lastBytes = null;
      lastAt = null;
      speed = null;
    },
  };
}

/** "۲٫۴ مگابایت/ثانیه" style speed line via i18n keys, '' when unknown. */
export function formatDownloadSpeed(bytesPerSecond, t, formatNumber = (value) => String(value)) {
  const speed = Number(bytesPerSecond);
  if (!Number.isFinite(speed) || speed <= 0) return '';
  if (speed >= 1024 * 1024) {
    return t('update.speedMb', {
      speed: formatNumber((speed / (1024 * 1024)).toFixed(1)),
    });
  }
  return t('update.speedKb', {
    speed: formatNumber(Math.max(1, Math.round(speed / 1024))),
  });
}

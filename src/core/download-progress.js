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

  if (progress?.status === 'paused') return t('about.updatePaused');
  return t('about.updateStarting');
}

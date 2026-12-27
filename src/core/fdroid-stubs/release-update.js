/**
 * F-Droid stub for src/core/release-update.js.
 *
 * vite.config.js resolves the real module to this file when building with
 * GEREH_FDROID=1, so no release-check code or update URL is present in the
 * F-Droid bundle at all. Exports mirror the real module; every function is
 * inert because the updater UI is also hidden in that variant.
 */
export { compareVersions } from '../version-compare.js';

export const GITHUB_RELEASES_API = '';

export class ReleaseCheckError extends Error {
  constructor(message, { kind = 'network', status = null, transient = false, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'ReleaseCheckError';
    this.kind = kind;
    this.status = status;
    this.transient = transient;
  }
}

export function isTransientHttpStatus() {
  return false;
}

export function isTransientReleaseCheckError() {
  return false;
}

export function findLatestAndroidAsset() {
  return null;
}

export function releaseNotesExcerpt() {
  return '';
}

export async function fetchLatestAndroidRelease() {
  return null;
}

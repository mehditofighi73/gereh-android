export const GITHUB_RELEASES_API = 'https://api.github.com/repos/mehditofighi73/gereh-android/releases/latest';

/**
 * Release-check failures split into transient (network, rate limit, GitHub
 * 5xx — worth retrying soon) and unusable (the release data itself cannot
 * be trusted or is incomplete — retrying immediately cannot help).
 */
export class ReleaseCheckError extends Error {
  constructor(message, { kind = 'network', status = null, transient = true, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'ReleaseCheckError';
    this.kind = kind;
    this.status = status;
    this.transient = transient;
  }
}

export function isTransientHttpStatus(status) {
  const code = Number(status);
  return code === 403 || code === 408 || code === 425 || code === 429
    || (code >= 500 && code <= 599);
}

export function isTransientReleaseCheckError(error) {
  if (error instanceof ReleaseCheckError) return error.transient;
  // A raw fetch rejection is a network failure by definition.
  return error instanceof TypeError;
}

function unusableRelease(message) {
  return new ReleaseCheckError(message, { kind: 'unusable', transient: false });
}

export function compareVersions(left, right) {
  const parse = (value) => {
    const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(alpha|beta|rc)\.(0|[1-9]\d*))?$/.exec(String(value));
    if (!match) throw new Error('Invalid semantic version: ' + value);
    return {
      core: match.slice(1, 4).map(Number),
      stage: match[4] ? ({ alpha: 0, beta: 1, rc: 2 }[match[4]]) : 3,
      stageNumber: match[5] ? Number(match[5]) : 0,
    };
  };
  const a = parse(left);
  const b = parse(right);
  for (let i = 0; i < 3; i++) {
    if (a.core[i] !== b.core[i]) return a.core[i] < b.core[i] ? -1 : 1;
  }
  if (a.stage !== b.stage) return a.stage < b.stage ? -1 : 1;
  return Math.sign(a.stageNumber - b.stageNumber);
}

export function findLatestAndroidAsset(release) {
  if (!release || release.draft || release.prerelease || typeof release.tag_name !== 'string') {
    throw unusableRelease('No stable public GitHub release is available.');
  }
  const tag = release.tag_name;
  const assetName = 'gereh-' + tag + '-android.apk';
  const checksumName = 'gereh-' + tag + '-android-apk.sha256';
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const asset = assets.find((item) => item.name === assetName && typeof item.browser_download_url === 'string');
  const checksum = assets.find((item) => item.name === checksumName && typeof item.browser_download_url === 'string');
  if (!asset) throw unusableRelease('The latest release does not contain its signed Android APK.');
  if (!checksum) throw unusableRelease('The latest release does not contain its APK checksum.');
  const validateUrl = (value, name) => {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== 'github.com' ||
        url.pathname !== '/mehditofighi73/gereh-android/releases/download/' + tag + '/' + name) {
      throw unusableRelease('The release asset URL did not pass repository validation.');
    }
    return value;
  };
  return {
    tag,
    version: tag.replace(/^v/, ''),
    name: asset.name,
    url: validateUrl(asset.browser_download_url, assetName),
    checksumName: checksum.name,
    checksumUrl: validateUrl(checksum.browser_download_url, checksumName),
  };
}


/**
 * Short plain-text excerpt of the release notes for the update banner.
 * Markdown structure is stripped; the caller must still escape the text
 * before inserting it into HTML.
 */
export function releaseNotesExcerpt(release, maxLength = 240) {
  const body = typeof release?.body === 'string' ? release.body : '';
  const text = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/[*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > maxLength / 2 ? cut.slice(0, lastSpace) : cut).trimEnd() + '…';
}

export async function fetchLatestAndroidRelease(fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(GITHUB_RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });
  } catch (error) {
    throw new ReleaseCheckError('GitHub release check could not reach the network.', {
      kind: 'network',
      transient: true,
      cause: error,
    });
  }
  if (!response.ok) {
    const status = Number(response.status) || null;
    throw new ReleaseCheckError('GitHub release check failed (' + status + ').', {
      kind: status === 403 || status === 429 ? 'rate-limited' : 'http',
      status,
      transient: isTransientHttpStatus(status),
    });
  }
  try {
    return await response.json();
  } catch (error) {
    throw new ReleaseCheckError('GitHub release check returned unreadable data.', {
      kind: 'network',
      transient: true,
      cause: error,
    });
  }
}

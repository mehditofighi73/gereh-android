export const GITHUB_RELEASES_API = 'https://api.github.com/repos/mehditofighi73/gereh-android/releases/latest';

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
    throw new Error('No stable public GitHub release is available.');
  }
  const tag = release.tag_name;
  const assetName = 'gereh-' + tag + '-android.apk';
  const checksumName = 'gereh-' + tag + '-android-apk.sha256';
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const asset = assets.find((item) => item.name === assetName && typeof item.browser_download_url === 'string');
  const checksum = assets.find((item) => item.name === checksumName && typeof item.browser_download_url === 'string');
  if (!asset) throw new Error('The latest release does not contain its signed Android APK.');
  if (!checksum) throw new Error('The latest release does not contain its APK checksum.');
  const validateUrl = (value, name) => {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== 'github.com' ||
        url.pathname !== '/mehditofighi73/gereh-android/releases/download/' + tag + '/' + name) {
      throw new Error('The release asset URL did not pass repository validation.');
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
  const response = await fetchImpl(GITHUB_RELEASES_API, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('GitHub release check failed (' + response.status + ').');
  return response.json();
}

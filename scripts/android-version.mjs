export function getAndroidVersionMetadata(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version));
  if (!match) throw new Error('Expected a semantic version in MAJOR.MINOR.PATCH format.');
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  const versionCode = major * 10000 + minor * 100 + patch;
  if (!Number.isSafeInteger(versionCode) || versionCode < 1) {
    throw new Error('Calculated Android versionCode is invalid.');
  }
  return { versionName: match[1] + '.' + match[2] + '.' + match[3], versionCode };
}

export function getAndroidVersionMetadata(version) {
  const match = /^(0|[1-9][0-9]*)[.](0|[1-9][0-9]*)[.](0|[1-9][0-9]*)(?:-(alpha|beta|rc)[.](0|[1-9][0-9]*))?$/.exec(String(version));
  if (!match) {
    throw new Error('Expected MAJOR.MINOR.PATCH with an optional alpha.N, beta.N or rc.N prerelease.');
  }

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  const prerelease = match[4] ?? null;
  const prereleaseNumber = match[5] === undefined ? null : Number(match[5]);

  // Keep prereleases below their matching stable release while leaving room
  // for up to 29 alpha, beta and release-candidate builds in each version.
  if (minor > 99 || patch > 99 || major > 2099) {
    throw new Error('Version components exceed the supported Android versionCode range.');
  }

  let suffix = 99;
  if (prerelease) {
    if (prereleaseNumber < 1 || prereleaseNumber > 29) {
      throw new Error('Prerelease number must be between 1 and 29.');
    }
    const stageOffset = { alpha: 0, beta: 30, rc: 60 }[prerelease];
    suffix = stageOffset + prereleaseNumber;
  }

  const versionCode = major * 1_000_000 + minor * 10_000 + patch * 100 + suffix;
  if (!Number.isSafeInteger(versionCode) || versionCode < 1 || versionCode > 2_100_000_000) {
    throw new Error('Calculated Android versionCode is outside the supported range.');
  }

  const versionName = `${major}.${minor}.${patch}${prerelease ? `-${prerelease}.${prereleaseNumber}` : ''}`;
  return { versionName, versionCode };
}

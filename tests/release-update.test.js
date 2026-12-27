import test from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions, findLatestAndroidAsset, fetchLatestAndroidRelease, isTransientReleaseCheckError, GITHUB_RELEASES_API } from '../src/core/release-update.js';

test('semantic versions order prereleases below stable releases', () => {
  assert.equal(compareVersions('1.6.0-rc.1', '1.6.0'), -1);
  assert.equal(compareVersions('1.6.0-beta.2', '1.6.0-rc.1'), -1);
  assert.equal(compareVersions('1.6.0', '1.5.99'), 1);
  assert.equal(compareVersions('1.6.0', '1.6.0'), 0);
});

test('latest Android asset is selected by exact tag-derived name and trusted URL', () => {
  const release = {
    tag_name: 'v1.6.0',
    draft: false,
    prerelease: false,
    assets: [{
      name: 'gereh-v1.6.0-android.apk',
      browser_download_url: 'https://github.com/mehditofighi73/gereh-android/releases/download/v1.6.0/gereh-v1.6.0-android.apk',
    }, {
      name: 'gereh-v1.6.0-android-apk.sha256',
      browser_download_url: 'https://github.com/mehditofighi73/gereh-android/releases/download/v1.6.0/gereh-v1.6.0-android-apk.sha256',
    }],
  };
  assert.deepEqual(findLatestAndroidAsset(release), {
    tag: 'v1.6.0',
    version: '1.6.0',
    name: 'gereh-v1.6.0-android.apk',
    url: release.assets[0].browser_download_url,
    checksumName: 'gereh-v1.6.0-android-apk.sha256',
    checksumUrl: release.assets[1].browser_download_url,
  });
});

test('release asset validation rejects drafts, prereleases, missing APKs and foreign URLs', () => {
  const base = {
    tag_name: 'v1.6.0',
    draft: false,
    prerelease: false,
    assets: [{
      name: 'gereh-v1.6.0-android.apk',
      browser_download_url: 'https://github.com/mehditofighi73/gereh-android/releases/download/v1.6.0/gereh-v1.6.0-android.apk',
    }, {
      name: 'gereh-v1.6.0-android-apk.sha256',
      browser_download_url: 'https://github.com/mehditofighi73/gereh-android/releases/download/v1.6.0/gereh-v1.6.0-android-apk.sha256',
    }],
  };
  assert.throws(() => findLatestAndroidAsset({ ...base, prerelease: true }));
  assert.throws(() => findLatestAndroidAsset({ ...base, assets: [] }));
  assert.throws(() => findLatestAndroidAsset({ ...base, assets: base.assets.slice(0, 1) }));
  assert.throws(() => findLatestAndroidAsset({ ...base, assets: [{ ...base.assets[0], browser_download_url: 'https://evil.example/app.apk' }] }));
});

test('latest release request uses GitHub API and no-store caching', async () => {
  let request;
  const expected = { tag_name: 'v1.6.0' };
  const result = await fetchLatestAndroidRelease(async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => expected };
  });
  assert.equal(request.url, GITHUB_RELEASES_API);
  assert.equal(request.options.cache, 'no-store');
  assert.equal(result, expected);
});



test('release check failures distinguish transient network/rate-limit from unusable data', async () => {
  for (const status of [403, 408, 429, 500, 503]) {
    await assert.rejects(
      fetchLatestAndroidRelease(async () => ({ ok: false, status })),
      (error) => error.status === status && isTransientReleaseCheckError(error),
    );
  }
  await assert.rejects(
    fetchLatestAndroidRelease(async () => ({ ok: false, status: 404 })),
    (error) => error.status === 404 && !isTransientReleaseCheckError(error),
  );
  await assert.rejects(
    fetchLatestAndroidRelease(async () => { throw new TypeError('offline'); }),
    (error) => error.kind === 'network' && isTransientReleaseCheckError(error),
  );
  assert.throws(
    () => findLatestAndroidAsset({ tag_name: 'v1.6.0', draft: true, prerelease: false, assets: [] }),
    (error) => error.kind === 'unusable' && !isTransientReleaseCheckError(error),
  );
});

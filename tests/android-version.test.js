import test from 'node:test';
import assert from 'node:assert/strict';
import { getAndroidVersionMetadata } from '../scripts/android-version.mjs';

test('stable Android version metadata is monotonic and preserves the version name', () => {
  assert.deepEqual(getAndroidVersionMetadata('1.0.3'), {
    versionName: '1.0.3',
    versionCode: 1000399,
  });
  assert.deepEqual(getAndroidVersionMetadata('1.1.0'), {
    versionName: '1.1.0',
    versionCode: 1010099,
  });
  assert.deepEqual(getAndroidVersionMetadata('1.1.2'), {
    versionName: '1.1.2',
    versionCode: 1010299,
  });
});

test('alpha, beta and release candidates sort below their matching stable release', () => {
  const alpha = getAndroidVersionMetadata('1.2.0-alpha.1');
  const beta1 = getAndroidVersionMetadata('1.2.0-beta.1');
  const beta2 = getAndroidVersionMetadata('1.2.0-beta.2');
  const rc = getAndroidVersionMetadata('1.2.0-rc.1');
  const stable = getAndroidVersionMetadata('1.2.0');

  assert.equal(alpha.versionName, '1.2.0-alpha.1');
  assert.ok(alpha.versionCode < beta1.versionCode);
  assert.ok(beta1.versionCode < beta2.versionCode);
  assert.ok(beta2.versionCode < rc.versionCode);
  assert.ok(rc.versionCode < stable.versionCode);
  assert.ok(beta1.versionCode > getAndroidVersionMetadata('1.1.2').versionCode);
});

test('invalid or unsupported semantic versions are rejected', () => {
  for (const version of [
    '1.0',
    'v1.0.3',
    '1.2.0-preview.1',
    '1.2.0-beta',
    '1.2.0-beta.0',
    '1.2.0-beta.30',
    '1.100.0',
    '1.0.100',
  ]) {
    assert.throws(() => getAndroidVersionMetadata(version));
  }
});

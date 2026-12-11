import test from 'node:test';
import assert from 'node:assert/strict';
import { getAndroidVersionMetadata } from '../scripts/android-version.mjs';

test('Android version metadata follows the app semantic version', () => {
  assert.deepEqual(getAndroidVersionMetadata('1.0.3'), {
    versionName: '1.0.3',
    versionCode: 10003,
  });
  assert.deepEqual(getAndroidVersionMetadata('1.1.0'), {
    versionName: '1.1.0',
    versionCode: 10100,
  });
  assert.deepEqual(getAndroidVersionMetadata('1.1.1'), {
    versionName: '1.1.1',
    versionCode: 10101,
  });
});

test('invalid semantic versions are rejected', () => {
  assert.throws(() => getAndroidVersionMetadata('1.0'), /MAJOR\.MINOR\.PATCH/);
  assert.throws(() => getAndroidVersionMetadata('v1.0.3'), /MAJOR\.MINOR\.PATCH/);
});

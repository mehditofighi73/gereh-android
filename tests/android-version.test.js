import test from 'node:test';
import assert from 'node:assert/strict';
import { getAndroidVersionMetadata } from '../scripts/android-version.mjs';

test('Android version metadata follows the app semantic version', () => {
  assert.deepEqual(getAndroidVersionMetadata('1.0.2'), {
    versionName: '1.0.2',
    versionCode: 10002,
  });
  assert.deepEqual(getAndroidVersionMetadata('1.1.0'), {
    versionName: '1.1.0',
    versionCode: 10100,
  });
});

test('invalid semantic versions are rejected', () => {
  assert.throws(() => getAndroidVersionMetadata('1.0'), /MAJOR\.MINOR\.PATCH/);
  assert.throws(() => getAndroidVersionMetadata('v1.0.2'), /MAJOR\.MINOR\.PATCH/);
});

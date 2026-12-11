import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldRegisterServiceWorker } from '../src/platform.js';

test('does not register a PWA service worker in native Capacitor WebViews', () => {
  assert.equal(shouldRegisterServiceWorker({ isNative: true, protocol: 'https:' }), false);
});

test('registers the PWA service worker on supported web origins only', () => {
  assert.equal(shouldRegisterServiceWorker({ isNative: false, protocol: 'https:' }), true);
  assert.equal(shouldRegisterServiceWorker({ isNative: false, protocol: 'http:' }), true);
  assert.equal(shouldRegisterServiceWorker({ isNative: false, protocol: 'file:' }), false);
});

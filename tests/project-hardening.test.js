import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('canonical level data generator is reproducible and validates all levels', () => {
  const output = execFileSync(process.execPath, ['tools/gen-levels.mjs', '--check'], { encoding: 'utf8' });
  assert.match(output, /60 authored levels/);
});

test('native builds do not register the web service worker and debug handle is dev-only', () => {
  const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(source, /if \(!isNative\(\) && 'serviceWorker' in navigator/);
  assert.match(source, /if \(import\.meta\.env\.DEV\) window\.__gereh = app/);
});

test('release workflow is tag-only and signing uses a Gradle init script', () => {
  const source = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');
  assert.match(source, /tags:\s*\n\s*- "v\*"/);
  assert.doesNotMatch(source, /feature\/v1\.0\.2-progression/);
  assert.doesNotMatch(source, /branches:/);
  assert.match(source, /android-release\.init\.gradle/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { CHAPTERS, LEVELS } from '../src/data/levels.js';

test('canonical level source exactly matches the generated runtime catalogue', async () => {
  const source = JSON.parse(await readFile(new URL('../src/data/levels.source.json', import.meta.url), 'utf8'));
  assert.deepEqual(CHAPTERS, source.chapters);
  assert.deepEqual(LEVELS, source.levels);
  assert.equal(CHAPTERS.length, 10);
  assert.equal(LEVELS.length, 144);
});

test('the checked-in level catalogue can be regenerated deterministically', () => {
  execFileSync(process.execPath, ['tools/gen-levels.mjs', '--check'], { stdio: 'pipe' });
});

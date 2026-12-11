import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

test('generated campaign levels match the committed source data', () => {
  const output = execFileSync(process.execPath, ['tools/gen-levels.mjs', '--check'], { encoding: 'utf8' });
  assert.match(output, /60 levels/);
});

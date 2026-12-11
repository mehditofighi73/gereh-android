import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('user backup values are not interpolated into the app HTML templates', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /All callers pass application-authored templates/);
  assert.doesNotMatch(app, /stats\.innerHTML|cell\.innerHTML/);
  assert.match(app, /stats\.replaceChildren\(\)/);
  assert.match(app, /numberNode\.textContent/);
});

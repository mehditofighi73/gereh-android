import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIVE_DIFFICULTIES,
  puzzleFingerprint,
  generateValidatedLivePuzzle,
} from '../src/core/live-puzzles.js';
import { normalizeLevel, validateLevel } from '../src/core/level.js';

test('generateValidatedLivePuzzle is deterministic for a fixed seedKey', () => {
  const a = generateValidatedLivePuzzle({ difficulty: 'calm', pattern: 'corners', seedKey: 'gereh-2-test' });
  const b = generateValidatedLivePuzzle({ difficulty: 'calm', pattern: 'corners', seedKey: 'gereh-2-test' });
  assert.ok(a && b);
  assert.equal(a.fingerprint, b.fingerprint);
  assert.equal(a.uniqueness, b.uniqueness);
});

test('every live difficulty tier yields a structurally valid, solvable puzzle', () => {
  for (const tier of LIVE_DIFFICULTIES) {
    const def = generateValidatedLivePuzzle({ difficulty: tier.id, seedKey: `tier-check-${tier.id}`, budgetMs: 1400 });
    assert.ok(def, `failed to generate for ${tier.id}`);
    const norm = normalizeLevel(def);
    assert.ok(norm);
    assert.deepEqual(validateLevel(norm), [], `validation failed for ${tier.id}`);
    assert.ok(['unique', 'multiple', 'verified-solution'].includes(def.uniqueness));
  }
});

test('duplicate fingerprint exclusion prevents returning the exact same board twice', () => {
  const first = generateValidatedLivePuzzle({ difficulty: 'calm', pattern: 'none', seedKey: 'dup-test' });
  assert.ok(first);
  const fp = puzzleFingerprint(first);
  const second = generateValidatedLivePuzzle({
    difficulty: 'calm',
    pattern: 'none',
    seedKey: 'dup-test',
    seenFingerprints: [fp],
  });
  assert.ok(second);
  assert.notEqual(second.fingerprint, fp);
});

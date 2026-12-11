import test from 'node:test';
import assert from 'node:assert/strict';
import { getAdaptiveProfile, getDailyDifficultyProfile, normalizeAdaptiveHistory } from '../src/core/adaptive.js';
import { generateLevel } from '../src/core/generator.js';
import { hashString } from '../src/core/rng.js';
import { normalizeLevel, validateLevel } from '../src/core/level.js';

function attempts({ moves, par = 50, stars, count = 4, prefix = 'level' }) {
  return Array.from({ length: count }, (_, index) => ({
    levelId: prefix + '-' + index,
    moves,
    par,
    time: 60000 + index * 1000,
    stars,
    difficulty: 3,
  }));
}

test('new players stay balanced until at least three campaign clears are recorded', () => {
  assert.equal(getAdaptiveProfile([]).tier, 'balanced');
  const warmingUp = getAdaptiveProfile(attempts({ moves: 50, stars: 3, count: 2 }));
  assert.equal(warmingUp.tier, 'balanced');
  assert.equal(warmingUp.samples, 2);
});

test('recent strong performance moves the profile to challenging', () => {
  const profile = getAdaptiveProfile(attempts({ moves: 52, stars: 3, count: 5 }));
  assert.equal(profile.tier, 'challenging');
  assert.equal(profile.samples, 5);
  assert.ok(profile.score >= 82);
});

test('repeated low-star, high-move results move the profile to supportive', () => {
  const profile = getAdaptiveProfile(attempts({ moves: 76, stars: 1, count: 4 }));
  assert.equal(profile.tier, 'supportive');
  assert.ok(profile.score < 42);
});

test('middle-range results stay balanced and only the latest six attempts are considered', () => {
  const mixed = [
    ...attempts({ moves: 80, stars: 1, count: 6, prefix: 'old' }),
    ...attempts({ moves: 55, stars: 2, count: 6, prefix: 'recent' }),
  ];
  const profile = getAdaptiveProfile(mixed);
  assert.equal(profile.samples, 6);
  assert.equal(profile.tier, 'balanced');
  assert.equal(profile.averageStars, 2);
});

test('daily difficulty profiles change board size, colours and wall layout by tier', () => {
  const easy = getDailyDifficultyProfile('supportive');
  const normal = getDailyDifficultyProfile('balanced');
  const hard = getDailyDifficultyProfile('challenging');
  assert.deepEqual([easy.w, easy.h, easy.colors, easy.wallPattern, easy.hintCount], [5, 5, 3, 'none', 2]);
  assert.deepEqual([normal.w, normal.h, normal.colors, normal.wallPattern, normal.hintCount], [6, 6, 5, 'corners', 1]);
  assert.deepEqual([hard.w, hard.h, hard.colors, hard.wallPattern, hard.hintCount], [7, 7, 5, 'scatter', 1]);
  assert.equal(getDailyDifficultyProfile('invalid').tier, 'balanced');
});

test('adaptive history normalization rejects malformed backup records and bounds storage', () => {
  const valid = attempts({ moves: 55, stars: 2, count: 15 });
  const normalized = normalizeAdaptiveHistory(valid);
  assert.equal(normalized.length, 12);
  assert.equal(normalized[0].levelId, 'level-3');
  assert.equal(normalizeAdaptiveHistory([{ levelId: 'bad' }], true), null);
  assert.deepEqual(normalizeAdaptiveHistory([{ levelId: 'bad' }]), []);
});

test('each adaptive daily tier generates a structurally valid solvable board', () => {
  for (const tier of ['supportive', 'balanced', 'challenging']) {
    const profile = getDailyDifficultyProfile(tier);
    const generated = generateLevel({
      w: profile.w,
      h: profile.h,
      colors: profile.colors,
      wallPattern: profile.wallPattern,
      seed: hashString('adaptive-smoke:' + tier),
      budgetMs: 2500,
    });
    assert.ok(generated, tier + ' daily generator returned no board');

    const level = normalizeLevel({
      ...generated,
      id: 'adaptive-' + tier,
      chapter: 0,
      name: { fa: 'آزمون', en: 'Test' },
      colors: profile.colors,
      difficulty: profile.difficulty,
    });
    assert.deepEqual(validateLevel(level), [], tier + ' daily board failed structural validation');
  }
});

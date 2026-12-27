import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/data/levels.js';
import {
  RECALIBRATED_CHAPTERS,
  deriveDifficulties,
  isotonicFit,
  scoreFromMetrics,
} from '../tools/difficulty-metrics.mjs';

// Difficulty labels for chapters 5-12 are derived from exact-solver metrics by
// tools/difficulty-metrics.mjs (see its header for the score formula and the
// isotonic chapter-target derivation). These tests pin the resulting
// catalogue properties without re-running the solver.

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const chapterLevels = (ch) => LEVELS.filter((level) => level.chapter === ch);
const chapterMeanDifficulty = (ch) => mean(chapterLevels(ch).map((level) => level.difficulty));

test('every campaign level difficulty is an integer in 1..5', () => {
  assert.equal(LEVELS.length, 180);
  for (const level of LEVELS) {
    assert.ok(
      Number.isInteger(level.difficulty) && level.difficulty >= 1 && level.difficulty <= 5,
      `${level.id}: difficulty ${level.difficulty} outside 1..5`,
    );
  }
});

test('chapter mean difficulty is non-decreasing across chapters 5-12', () => {
  const means = RECALIBRATED_CHAPTERS.map(chapterMeanDifficulty);
  for (let i = 1; i < means.length; i++) {
    assert.ok(
      means[i] >= means[i - 1] - 1e-9,
      `chapter ${RECALIBRATED_CHAPTERS[i]} mean ${means[i].toFixed(3)} < ` +
        `chapter ${RECALIBRATED_CHAPTERS[i - 1]} mean ${means[i - 1].toFixed(3)} ` +
        `(all means: ${means.map((m) => m.toFixed(3)).join(', ')})`,
    );
  }
});

test('each recalibrated chapter spreads difficulty over at least two values', () => {
  for (const ch of RECALIBRATED_CHAPTERS) {
    const values = new Set(chapterLevels(ch).map((level) => level.difficulty));
    assert.ok(values.size >= 2, `chapter ${ch}: all levels share difficulty ${[...values][0]}`);
  }
});

test('chapters 1-4 keep their original labels and chapter 5 stays continuous with chapter 4', () => {
  for (let ch = 1; ch <= 4; ch++) {
    assert.equal(chapterMeanDifficulty(ch), ch, `chapter ${ch} mean difficulty changed`);
  }
  assert.ok(
    chapterMeanDifficulty(5) >= chapterMeanDifficulty(4),
    'chapter 5 mean difficulty drops below chapter 4',
  );
});

test('isotonic fit pools a dipping chapter with its predecessor', () => {
  // Mirrors the real pattern: chapter 11 raw mean score dips below chapter 10.
  const fitted = isotonicFit([4.7, 5.0, 4.9, 5.8, 6.5, 8.4, 6.6, 7.7], [16, 12, 18, 18, 18, 18, 18, 18]);
  for (let i = 1; i < fitted.length; i++) assert.ok(fitted[i] >= fitted[i - 1]);
  assert.equal(fitted[1], fitted[2], 'chapters 6-7 pool');
  assert.equal(fitted[5], fitted[6], 'chapters 10-11 pool');
});

test('derived difficulty is clamped to 1..5, ordered by score within a chapter, and monotonic in chapter mean', () => {
  const rows = [];
  for (const ch of RECALIBRATED_CHAPTERS) {
    // Deliberately non-monotonic chapter score means, wide within-chapter spread.
    const base = ch === 11 ? 6.6 : 4.5 + (ch - 5) * 0.5;
    for (let i = 0; i < 10; i++) rows.push({ id: `c${ch}-${i}`, chapter: ch, score: base + (i - 4.5) * 0.8 });
  }
  const { derived, chapters } = deriveDifficulties(rows);
  for (const row of rows) {
    const difficulty = derived.get(row.id);
    assert.ok(Number.isInteger(difficulty) && difficulty >= 1 && difficulty <= 5, `${row.id}: ${difficulty}`);
  }
  for (const ch of RECALIBRATED_CHAPTERS) {
    const sorted = rows.filter((r) => r.chapter === ch).sort((a, b) => a.score - b.score);
    for (let i = 1; i < sorted.length; i++) {
      assert.ok(
        derived.get(sorted[i].id) >= derived.get(sorted[i - 1].id),
        `chapter ${ch}: higher score got lower difficulty`,
      );
    }
  }
  const means = RECALIBRATED_CHAPTERS.map((ch) => chapters.get(ch).meanDifficulty);
  for (let i = 1; i < means.length; i++) assert.ok(means[i] >= means[i - 1] - 1e-9);
});

test('score rises with solver effort and with a proven-unique or capped search', () => {
  const base = { nodes1: 100, nodes2: 1000, playable: 46, colors: 6, meanPath: 7.7, span: 4.1, status: 'multi' };
  assert.ok(scoreFromMetrics({ ...base, nodes2: 100_000 }) > scoreFromMetrics(base));
  assert.ok(scoreFromMetrics({ ...base, nodes1: 100_000 }) > scoreFromMetrics(base));
  assert.ok(scoreFromMetrics({ ...base, status: 'unique' }) > scoreFromMetrics(base));
  assert.ok(scoreFromMetrics({ ...base, status: 'capped' }) > scoreFromMetrics({ ...base, status: 'unique' }));
  assert.ok(scoreFromMetrics({ ...base, playable: 88, meanPath: 12.6 }) > scoreFromMetrics(base));
});

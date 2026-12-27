import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { CHAPTERS, LEVELS } from '../src/data/levels.js';
import { MIRROR_LEVELS } from '../src/data/mirror-levels.js';
import { BRIDGE_LEVELS } from '../src/data/bridge-levels.js';
import { canonicalLevelSignature } from '../src/core/canonical-level.js';

test('canonical level source exactly matches the generated runtime catalogue', async () => {
  const source = JSON.parse(await readFile(new URL('../src/data/levels.source.json', import.meta.url), 'utf8'));
  assert.deepEqual(CHAPTERS, source.chapters);
  assert.deepEqual(LEVELS, source.levels);
  assert.equal(CHAPTERS.length, 12);
  assert.equal(LEVELS.length, 180);
});

test('the checked-in level catalogue can be regenerated deterministically', () => {
  execFileSync(process.execPath, ['tools/gen-levels.mjs', '--check'], { stdio: 'pipe' });
});


const cellKey = ([x, y]) => `${x},${y}`;

test('every campaign solution is orthogonal, non-overlapping, and covers the playable board', () => {
  const ids = new Set();
  for (const level of LEVELS) {
    assert.equal(ids.has(level.id), false, `duplicate level id: ${level.id}`);
    ids.add(level.id);
    const walls = new Set(level.walls.map(cellKey));
    assert.equal(walls.size, level.walls.length, `${level.id}: duplicate wall`);
    for (const [x, y] of level.walls) {
      assert.ok(x >= 0 && x < level.w && y >= 0 && y < level.h, `${level.id}: wall out of bounds`);
    }
    const dotsByColor = Array.from({ length: level.colors }, () => []);
    for (const [x, y, color] of level.dots) {
      assert.ok(Number.isInteger(color) && color >= 0 && color < level.colors, `${level.id}: invalid dot color`);
      assert.ok(x >= 0 && x < level.w && y >= 0 && y < level.h, `${level.id}: dot out of bounds`);
      assert.equal(walls.has(`${x},${y}`), false, `${level.id}: dot on wall`);
      dotsByColor[color].push(`${x},${y}`);
    }
    assert.equal(level.solution.length, level.colors, `${level.id}: path count`);
    const occupied = new Set();
    for (let color = 0; color < level.solution.length; color++) {
      const path = level.solution[color];
      assert.ok(path.length >= 2, `${level.id}: path too short`);
      const keys = path.map(cellKey);
      assert.ok(dotsByColor[color].includes(keys[0]), `${level.id}: start is not a matching endpoint`);
      assert.ok(dotsByColor[color].includes(keys.at(-1)), `${level.id}: end is not a matching endpoint`);
      for (const dot of dotsByColor[color]) assert.ok(keys.includes(dot), `${level.id}: missing colour endpoint`);
      for (let i = 0; i < path.length; i++) {
        const [x, y] = path[i], key = keys[i];
        assert.ok(x >= 0 && x < level.w && y >= 0 && y < level.h, `${level.id}: path out of bounds`);
        assert.equal(walls.has(key), false, `${level.id}: path crosses wall`);
        assert.equal(occupied.has(key), false, `${level.id}: overlapping path cell ${key}`);
        occupied.add(key);
        if (i > 0) {
          const [px, py] = path[i - 1];
          assert.equal(Math.abs(x - px) + Math.abs(y - py), 1, `${level.id}: non-orthogonal step`);
        }
      }
    }
    assert.equal(occupied.size, level.w * level.h - walls.size, `${level.id}: board not fully covered`);
    for (const [rawColor, points] of Object.entries(level.prefill || {})) {
      const color = Number(rawColor);
      assert.ok(Number.isInteger(color) && color >= 0 && color < level.colors, `${level.id}: invalid prefill color`);
      assert.ok(Array.isArray(points) && points.length > 0, `${level.id}: invalid prefill path`);
      const solution = level.solution[color];
      assert.ok(points.length <= solution.length, `${level.id}: prefill exceeds solution`);
      for (let i = 0; i < points.length; i++) {
        assert.deepEqual(points[i], solution[i], `${level.id}: prefill must match the solution prefix`);
      }
    }
  }
  assert.equal(ids.size, 180);
});


test('late maze chapters use distinct puzzles with fewer, better-spaced knots', () => {
  const fingerprint = (level) => JSON.stringify({
    w: level.w,
    h: level.h,
    walls: level.walls,
    dots: level.dots,
    solution: level.solution,
  });
  const late = LEVELS.filter((level) => level.chapter >= 8);
  assert.equal(late.length, 90);
  const seen = new Set(LEVELS.filter((level) => level.chapter < 8).map(fingerprint));
  for (const level of late) {
    const key = fingerprint(level);
    assert.equal(seen.has(key), false, `${level.id}: duplicates a campaign puzzle`);
    seen.add(key);
    const dotsByColor = Array.from({ length: level.colors }, () => 0);
    for (const [, , color] of level.dots) dotsByColor[color]++;
    for (let color = 0; color < level.colors; color++) {
      assert.ok(dotsByColor[color] >= 2, `${level.id}: each colour needs its two endpoints`);
      assert.ok(dotsByColor[color] <= 5, `${level.id}: too many knots on one colour`);
    }
  }
});


test('late maze chapters scale board size while keeping visible knots sparse and separated', () => {
  const expectations = {
    8: { w: 8, h: 8, colors: 6, walls: 7, maxDots: 16, maxAverageDots: 15, maxAdjacentPairs: 9, maxPairsWithin2: 20 },
    9: { w: 9, h: 9, colors: 7, walls: 12, maxDots: 18, maxAverageDots: 16, maxAdjacentPairs: 10, maxPairsWithin2: 19 },
    10: { w: 10, h: 10, colors: 7, walls: 9, maxDots: 26, maxAverageDots: 19, maxAdjacentPairs: 9, maxPairsWithin2: 25 },
    11: { w: 9, h: 9, colors: 6, walls: 11, maxDots: 20, maxAverageDots: 16, maxAdjacentPairs: 10, maxPairsWithin2: 20 },
    12: { w: 10, h: 10, colors: 7, walls: 8, maxDots: 28, maxAverageDots: 22, maxAdjacentPairs: 12, maxPairsWithin2: 28, maxAvgWithin2: 17 },
  };
  for (const [chapter, expected] of Object.entries(expectations)) {
    const levels = LEVELS.filter((level) => level.chapter === Number(chapter));
    assert.equal(levels.length, 18);
    assert.ok(levels.reduce((sum, level) => sum + level.dots.length, 0) / levels.length <= expected.maxAverageDots, `chapter ${chapter}: too many visible knots on average`);
    let totalAdjacentPairs = 0;
    let totalPairsWithin2 = 0;
    for (const level of levels) {
      assert.equal(level.w, expected.w, `${level.id}: board width`);
      assert.equal(level.h, expected.h, `${level.id}: board height`);
      assert.equal(level.colors, expected.colors, `${level.id}: colour count`);
      assert.ok(level.walls.length >= expected.walls, `${level.id}: maze wall density`);
      assert.ok(level.dots.length <= expected.maxDots, `${level.id}: too many visible knots`);
      assert.ok(level.difficulty >= 1 && level.difficulty <= 5, `${level.id}: difficulty must stay within the five-level UI scale`);
      const counts = Array.from({ length: level.colors }, () => 0);
      for (const [, , color] of level.dots) counts[color]++;
      for (let color = 0; color < level.colors; color++) {
        assert.ok(counts[color] >= 2, `${level.id}: colour ${color} needs both endpoints`);
      }
      let adjacentPairs = 0;
      let pairsWithin2 = 0;
      for (let i = 0; i < level.dots.length; i++) {
        for (let j = i + 1; j < level.dots.length; j++) {
          const distance = Math.abs(level.dots[i][0] - level.dots[j][0]) + Math.abs(level.dots[i][1] - level.dots[j][1]);
          if (distance === 1) adjacentPairs++;
          if (distance <= 2) pairsWithin2++;
        }
      }
      assert.ok(adjacentPairs <= expected.maxAdjacentPairs, `${level.id}: too many adjacent knot pairs`);
      assert.ok(pairsWithin2 <= expected.maxPairsWithin2, `${level.id}: knots are too crowded`);
      totalAdjacentPairs += adjacentPairs;
      totalPairsWithin2 += pairsWithin2;
    }
    assert.ok(totalAdjacentPairs / levels.length <= 8, `chapter ${chapter}: too many adjacent knot pairs on average`);
    assert.ok(totalPairsWithin2 / levels.length <= (expected.maxAvgWithin2 ?? 16), `chapter ${chapter}: knots are too crowded on average`);
  }
});

test('no level duplicates another up to rotation, reflection, or colour permutation', () => {
  // Canonical signature: all 8 dihedral transforms, colour labels erased,
  // walls/bridges/prefill transformed too. This catches rotated, mirrored
  // and re-coloured copies, not just exact duplicates (the v2.6.0 test
  // only caught exact copies and missed 26 canonical duplicates in
  // chapters 6-7).
  for (const [pack, levels] of [
    ['campaign', LEVELS],
    ['mirror', MIRROR_LEVELS],
    ['bridge', BRIDGE_LEVELS],
  ]) {
    const seen = new Map();
    for (const level of levels) {
      const key = canonicalLevelSignature(level);
      assert.equal(seen.has(key), false,
        `${pack} ${level.id} duplicates ${seen.get(key)} up to symmetry/colour permutation`);
      seen.set(key, level.id);
    }
  }
});

test('canonical signature recognises a rotated, re-coloured copy as a duplicate', () => {
  const level = LEVELS.find((l) => l.id === 'c6-10'); // has prefill
  const rotate = ([x, y]) => [level.h - 1 - y, x];
  const copy = {
    ...level,
    id: 'copy',
    w: level.h,
    h: level.w,
    walls: level.walls.map(rotate),
    dots: level.dots.map(([x, y, c]) => [...rotate([x, y]), (c + 1) % level.colors]),
    prefill: Object.fromEntries(
      Object.entries(level.prefill).map(([c, cells]) => [
        (Number(c) + 1) % level.colors,
        cells.map(rotate),
      ]),
    ),
  };
  assert.equal(canonicalLevelSignature(copy), canonicalLevelSignature(level));
});

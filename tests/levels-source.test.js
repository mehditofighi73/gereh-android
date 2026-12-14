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
  assert.equal(ids.size, 144);
});


test('late maze chapters use distinct checkpointed puzzles', () => {
  const fingerprint = (level) => JSON.stringify({
    w: level.w,
    h: level.h,
    walls: level.walls,
    dots: level.dots,
    solution: level.solution,
  });
  const late = LEVELS.filter((level) => level.chapter >= 8);
  assert.equal(late.length, 54);
  const seen = new Set(LEVELS.filter((level) => level.chapter < 8).map(fingerprint));
  for (const level of late) {
    const key = fingerprint(level);
    assert.equal(seen.has(key), false, `${level.id}: duplicates a campaign puzzle`);
    seen.add(key);
    const dotsByColor = Array.from({ length: level.colors }, () => 0);
    for (const [, , color] of level.dots) dotsByColor[color]++;
    for (let color = 0; color < level.colors; color++) {
      assert.ok(dotsByColor[color] >= 3, `${level.id}: colour ${color} needs intermediate checkpoints`);
    }
  }
});


test('late maze chapters scale board size, colours, walls, and checkpoints', () => {
  const expectations = {
    8: { w: 8, h: 8, colors: 7, walls: 6, dotsPerColor: 5 },
    9: { w: 9, h: 9, colors: 8, walls: 10, dotsPerColor: 7 },
    10: { w: 10, h: 10, colors: 8, walls: 18, dotsPerColor: 8 },
  };
  for (const [chapter, expected] of Object.entries(expectations)) {
    const levels = LEVELS.filter((level) => level.chapter === Number(chapter));
    assert.equal(levels.length, 18);
    for (const level of levels) {
      assert.equal(level.w, expected.w, `${level.id}: board width`);
      assert.equal(level.h, expected.h, `${level.id}: board height`);
      assert.equal(level.colors, expected.colors, `${level.id}: colour count`);
      assert.ok(level.walls.length >= expected.walls, `${level.id}: maze wall density`);
      const counts = Array.from({ length: level.colors }, () => 0);
      for (const [, , color] of level.dots) counts[color]++;
      for (let color = 0; color < level.colors; color++) {
        assert.ok(counts[color] >= expected.dotsPerColor, `${level.id}: checkpoint density for colour ${color}`);
      }
    }
  }
});

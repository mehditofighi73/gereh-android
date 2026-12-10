import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/data/levels.js';
import {
  createStudioPuzzle,
  createUndoHistory,
  decodeStudioCode,
  encodeStudioCode,
  validateStudioLevel,
} from '../src/core/studio.js';

test('campaign level can be validated and round-tripped as a studio code', () => {
  const source = LEVELS[0];
  assert.equal(validateStudioLevel(source).valid, true);
  const code = encodeStudioCode(source);
  const decoded = decodeStudioCode(code);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.level.w, source.w);
  assert.equal(decoded.level.h, source.h);
  assert.deepEqual(decoded.level.solution, source.solution);
});

test('share code rejects malformed, oversized, and unsupported payloads', () => {
  assert.equal(decodeStudioCode('not-a-code').ok, false);
  assert.equal(decodeStudioCode('G1-' + 'a'.repeat(5000)).ok, false);
  const unsupported = 'G1-' + btoa(JSON.stringify({ schema: 99 }));
  assert.equal(decodeStudioCode(unsupported).ok, false);
});

test('validator rejects out-of-range cells and duplicate dot positions', () => {
  const source = structuredClone(LEVELS[0]);
  source.dots[0] = [99, 99, 0];
  assert.equal(validateStudioLevel(source).valid, false);

  const duplicate = structuredClone(LEVELS[0]);
  duplicate.dots[1] = [...duplicate.dots[0]];
  assert.equal(validateStudioLevel(duplicate).valid, false);
});

test('studio generation returns a validated puzzle and portable code', () => {
  const result = createStudioPuzzle({
    w: 4,
    h: 4,
    colors: 3,
    wallPattern: 'none',
    seed: 24681357,
    budgetMs: 1800,
  });
  assert.equal(result.ok, true, result.error);
  assert.equal(validateStudioLevel(result.level).valid, true);
  assert.equal(decodeStudioCode(result.code).ok, true);
});

test('custom obstacle layouts are preserved and parity-invalid layouts are rejected', () => {
  const valid = createStudioPuzzle({
    w: 4, h: 4, colors: 2, wallPattern: 'none',
    walls: [[1, 1]], seed: 24681358, budgetMs: 1800,
  });
  assert.equal(valid.ok, true, valid.error);
  assert.deepEqual(valid.level.walls, [[1, 1]]);
  const roundTrip = decodeStudioCode(valid.code);
  assert.equal(roundTrip.ok, true);
  assert.deepEqual(roundTrip.level.walls, [[1, 1]]);

  const invalid = createStudioPuzzle({
    w: 4, h: 4, colors: 2, wallPattern: 'none',
    walls: [[1, 1], [2, 2]], seed: 24681359, budgetMs: 1800,
  });
  assert.equal(invalid.ok, false);
  assert.match(invalid.error, /توازن/);
});

test('share-code validation rejects duplicate and border obstacle cells', () => {
  const source = structuredClone(LEVELS[0]);
  source.walls = [[1, 1], [1, 1]];
  assert.equal(validateStudioLevel(source).valid, false);

  const border = structuredClone(LEVELS[0]);
  border.walls = [[0, 1]];
  assert.equal(validateStudioLevel(border).valid, false);

  const rectangular = structuredClone(LEVELS[0]);
  rectangular.h = 5;
  assert.equal(validateStudioLevel(rectangular).valid, false);
});

test('Studio generator explains that only square boards are supported', () => {
  const result = createStudioPuzzle({
    w: 4, h: 5, colors: 2, wallPattern: 'none', seed: 24681360, budgetMs: 1200,
  });
  assert.equal(result.ok, false);
  assert.match(result.error, /مربعی/);
});

test('obstacle edit history supports undo, redo, branching, and bounded history', () => {
  const history = createUndoHistory(['1,1'], 2);
  history.commit(['1,1', '2,2']);
  history.commit(['2,2']);
  assert.deepEqual(history.undo(), ['1,1', '2,2']);
  assert.deepEqual(history.undo(), ['1,1']);
  assert.equal(history.canUndo(), false);
  assert.deepEqual(history.redo(), ['1,1', '2,2']);
  history.commit(['3,3']);
  assert.equal(history.canRedo(), false);
  history.commit(['4,4']);
  history.commit(['5,5']);
  assert.equal(history.canUndo(), true);
});

test('custom puzzle identifiers distinguish different boards with the same seed', () => {
  const twoColours = createStudioPuzzle({ w: 4, h: 4, colors: 2, seed: 13579, budgetMs: 1800 });
  const threeColours = createStudioPuzzle({ w: 4, h: 4, colors: 3, seed: 13579, budgetMs: 1800 });
  assert.equal(twoColours.ok, true, twoColours.error);
  assert.equal(threeColours.ok, true, threeColours.error);
  assert.notEqual(twoColours.level.id, threeColours.level.id);
  assert.equal(decodeStudioCode(twoColours.code).level.id, twoColours.level.id);
});

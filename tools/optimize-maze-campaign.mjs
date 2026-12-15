import { readFile, writeFile } from 'node:fs/promises';
import { normalizeLevel } from '../src/core/level.js';
import { createState } from '../src/core/state.js';
import { searchCompletions } from '../src/core/solver.js';
const sourcePath = new URL('../src/data/levels.source.json', import.meta.url);
const outputPath = new URL('../src/data/levels.js', import.meta.url);
const source = JSON.parse(await readFile(sourcePath, 'utf8'));
const NODE_CAP = 5_000_000;
function writeRuntimeCatalogue() {
  const output = [
    '// GENERATED from src/data/levels.source.json by tools/gen-levels.mjs — do not edit by hand.',
    'export const CHAPTERS = ' + JSON.stringify(source.chapters, null, 2) + ';',
    '', 'export const LEVELS = ' + JSON.stringify(source.levels) + ';', '',
  ].join('\n');
  return writeFile(outputPath, output);
}
function optimizeLevel(level) {
  const pathIndexes = level.solution.map((path) => new Map(path.map((point, index) => [point.join(','), index])));
  const groups = Array.from({ length: level.colors }, (_, color) => level.dots
    .filter((dot) => dot[2] === color)
    .sort((a, b) => pathIndexes[color].get(a.slice(0, 2).join(',')) - pathIndexes[color].get(b.slice(0, 2).join(','))));
  if (groups.some((group) => group.length < 2)) throw new Error(level.id + ': every colour must retain endpoints.');
  const originalCount = level.dots.length;
  let candidate = level;
  let proofNodes = 0;
  const uniform = new Set(groups.map((group) => group.length)).size === 1;
  if (uniform) {
    const knotsPerColour = groups[0].length;
    const intermediateCount = knotsPerColour - 2;
    let proven = false;
    for (let keep = 2; keep <= knotsPerColour && !proven; keep++) {
      const combinations = (values, count) => {
        if (count === 0) return [[]];
        if (count > values.length) return [];
        const result = [];
        for (let i = 0; i <= values.length - count; i++)
          for (const tail of combinations(values.slice(i + 1), count - 1)) result.push([values[i], ...tail]);
        return result;
      };
      const options = combinations(Array.from({ length: intermediateCount }, (_, i) => i), keep - 2);
      options.sort((a, b) => {
        const score = (indexes) => indexes.reduce((sum, index, i) => sum + Math.abs((index + 1) / (intermediateCount + 1) - (i + 1) / (indexes.length + 1)), 0);
        return score(a) - score(b);
      });
      for (const selectedIndexes of options) {
        const dots = [];
        for (const group of groups) dots.push(group[0], ...selectedIndexes.map((i) => group[i + 1]), group.at(-1));
        const trial = { ...level, dots };
        const result = searchCompletions(createState(normalizeLevel(trial)), { limit: 2, nodeCap: NODE_CAP });
        if (result.solutions.length === 1 && result.exhausted) {
          candidate = trial; proofNodes = result.nodes; proven = true; break;
        }
      }
    }
    if (!proven) throw new Error(level.id + ': unique solution could not be re-proven.');
  } else {
    const result = searchCompletions(createState(normalizeLevel(candidate)), { limit: 2, nodeCap: NODE_CAP });
    if (result.solutions.length !== 1 || !result.exhausted) throw new Error(level.id + ': existing knots do not prove unique.');
    proofNodes = result.nodes;
  }
  let greedyRemoved = 0;
  while (true) {
    const endpointKeys = new Set();
    for (let color = 0; color < candidate.colors; color++) {
      const path = candidate.solution[color];
      endpointKeys.add(path[0][0] + ',' + path[0][1] + ',' + color);
      endpointKeys.add(path.at(-1)[0] + ',' + path.at(-1)[1] + ',' + color);
    }
    const removable = candidate.dots.map((dot, index) => ({ dot, index }))
      .filter(({ dot }) => !endpointKeys.has(dot[0] + ',' + dot[1] + ',' + dot[2]))
      .map((item) => ({ ...item, nearest: Math.min(...candidate.dots.filter((_, i) => i !== item.index).map((other) => Math.abs(item.dot[0] - other[0]) + Math.abs(item.dot[1] - other[1]))) }))
      .sort((a, b) => a.nearest - b.nearest || a.dot[2] - b.dot[2] || a.index - b.index);
    let removed = false;
    for (const item of removable) {
      const trial = { ...candidate, dots: candidate.dots.filter((_, i) => i !== item.index) };
      const result = searchCompletions(createState(normalizeLevel(trial)), { limit: 2, nodeCap: NODE_CAP });
      if (result.solutions.length === 1 && result.exhausted) {
        candidate = trial; proofNodes = result.nodes; greedyRemoved++; removed = true; break;
      }
    }
    if (!removed) break;
  }
  return { level: candidate, originalCount, keptCount: candidate.dots.length, nodes: proofNodes, greedyRemoved };
}
const descriptions = {
  8: { fa: 'هشت‌درهشت و شش‌رنگ؛ گره‌های کمتر، مسیرهای بلندتر و دیوارهای هزارتویی با راه‌حل یکتا.', en: 'Eight-by-eight and six colours: fewer visible knots, longer routes, and maze walls with one proven solution.' },
  9: { fa: 'نه‌درنه و هفت‌رنگ؛ گره‌های میانیِ ضروری، گذرگاه‌های محدودتر و مسیرهای پیچیده با راه‌حل یکتا.', en: 'Nine-by-nine and seven colours: only necessary checkpoints, tighter corridors, and intricate routes with one proven solution.' },
  10: { fa: 'آزمون نهایی ده‌در‌ده با هفت‌رنگ؛ کمترین گره‌های لازم، مسیرهای طولانی و دیوارهای هزارتویی با راه‌حل یکتا.', en: 'The final ten-by-ten trial with seven colours: the fewest necessary knots, long routes, and maze walls with one proven solution.' },
};
for (const chapter of source.chapters) if (descriptions[chapter.id]) chapter.blurb = descriptions[chapter.id];
for (const chapter of [8, 9, 10]) {
  const rows = source.levels.filter((level) => level.chapter === chapter);
  if (rows.length !== 18) throw new Error('Chapter ' + chapter + ' must contain 18 levels.');
  const optimized = rows.map(optimizeLevel);
  const byId = new Map(optimized.map((row) => [row.level.id, row.level]));
  source.levels = source.levels.map((level) => byId.get(level.id) || level);
  await writeFile(sourcePath, JSON.stringify(source)); await writeRuntimeCatalogue();
  const before = optimized.reduce((sum, row) => sum + row.originalCount, 0);
  const after = optimized.reduce((sum, row) => sum + row.keptCount, 0);
  console.log('Chapter ' + chapter + ': ' + before + ' -> ' + after + ' knots; average=' + (after / 18).toFixed(1));
  for (const row of optimized) console.log(row.level.id + ': ' + row.originalCount + ' -> ' + row.keptCount + ', removed=' + row.greedyRemoved + ', proof nodes=' + row.nodes);
}
const late = source.levels.filter((level) => level.chapter >= 8);
if (source.levels.length !== 144 || late.length !== 54 || new Set(late.map((level) => JSON.stringify({ w: level.w, h: level.h, walls: level.walls, dots: level.dots, solution: level.solution }))).size !== 54) throw new Error('Optimized campaign identity check failed.');
await writeFile(sourcePath, JSON.stringify(source)); await writeRuntimeCatalogue();
console.log('Optimized 54 late-game puzzles; total campaign remains 144 levels.');

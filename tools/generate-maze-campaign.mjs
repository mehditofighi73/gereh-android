import { readFile, writeFile } from 'node:fs/promises';
import { generateLevel } from '../src/core/generator.js';
import { normalizeLevel } from '../src/core/level.js';
import { createState } from '../src/core/state.js';
import { searchCompletions } from '../src/core/solver.js';

const root = new URL('../', import.meta.url);
const sourcePath = new URL('../src/data/levels.source.json', import.meta.url);
const outputPath = new URL('../src/data/levels.js', import.meta.url);
const source = JSON.parse(await readFile(sourcePath, 'utf8'));
const configs = [
  { chapter: 8, w: 8, h: 8, colors: 7, walls: 8, checkpoints: 2, labelFa: 'پیچِ موج', labelEn: 'Wave Maze' },
  { chapter: 9, w: 9, h: 9, colors: 8, walls: 14, checkpoints: 3, labelFa: 'گرهِ رصد', labelEn: 'Observatory Knot' },
  { chapter: 10, w: 10, h: 10, colors: 8, walls: 6, checkpoints: 4, prefill: [0], wallPattern: 'scatter', budgetMs: 300, labelFa: 'آزمونِ عرش', labelEn: 'Throne Trial' },
];
const fingerprint = (level) => JSON.stringify({
  w: level.w, h: level.h, walls: level.walls, dots: level.dots, solution: level.solution,
});
const seen = new Set(source.levels.filter((level) => level.chapter <= 7).map(fingerprint));
const generated = [];
const quality = [];

function turnCount(level) {
  return level.solution.reduce((sum, path) => {
    let turns = 0;
    for (let i = 2; i < path.length; i++) {
      const a = path[i - 2], b = path[i - 1], c = path[i];
      if (b[0] - a[0] !== c[0] - b[0] || b[1] - a[1] !== c[1] - b[1]) turns++;
    }
    return sum + turns;
  }, 0);
}

for (const config of configs) {
  for (let number = 1; number <= 18; number++) {
    let accepted = null;
    let acceptedStats = null;
    const diagnostics = { noPath: 0, lowWalls: 0, duplicate: 0, multiple: 0, unproven: 0, unsolved: 0, lowTurns: 0, shortPath: 0 };
    for (let attempt = 0; attempt < 120 && !accepted; attempt++) {
      const raw = generateLevel({
        w: config.w,
        h: config.h,
        colors: config.colors,
        wallPattern: config.wallPattern || 'maze',
        wallCount: config.walls,
        checkpointsPerColor: config.checkpoints,
        prefill: config.prefill || [],
        seed: 20261214 + config.chapter * 100000 + number * 1000 + attempt,
        budgetMs: config.budgetMs || 120,
      });
      if (!raw) { diagnostics.noPath++; continue; }
      if (raw.walls.length < config.walls - 2) { diagnostics.lowWalls++; continue; }
      const level = {
        id: 'c' + config.chapter + '-' + String(number).padStart(2, '0'),
        chapter: config.chapter,
        name: {
          fa: config.labelFa + ' ' + String(number).padStart(2, '۰'),
          en: config.labelEn + ' ' + String(number).padStart(2, '0'),
        },
        w: config.w,
        h: config.h,
        colors: config.colors,
        walls: raw.walls,
        dots: raw.dots,
        solution: raw.solution,
        prefill: raw.prefill,
        difficulty: 5,
      };
      const key = fingerprint(level);
      if (seen.has(key)) { diagnostics.duplicate++; continue; }
      const state = createState(normalizeLevel(level));
      const result = searchCompletions(state, { limit: 2, nodeCap: 5_000_000 });
      if (result.solutions.length !== 1 || !result.exhausted) {
        if (result.solutions.length > 1) diagnostics.multiple++;
        else if (!result.exhausted) diagnostics.unproven++;
        else diagnostics.unsolved++;
        continue;
      }
      const turns = turnCount(level);
      const minPath = Math.min(...level.solution.map((path) => path.length));
      if (turns < config.w * 2) { diagnostics.lowTurns++; continue; }
      if (minPath < config.checkpoints + 2) { diagnostics.shortPath++; continue; }
      accepted = level;
      acceptedStats = { attempts: attempt + 1, walls: level.walls.length, dots: level.dots.length, turns, nodes: result.nodes };
      seen.add(key);
    }
    if (!accepted) {
      throw new Error('Unable to generate a proven unique maze for ' + config.chapter + '-' + number + ' after 120 attempts: ' + JSON.stringify(diagnostics));
    }
    generated.push(accepted);
    quality.push({ id: accepted.id, ...acceptedStats });
    console.log('Accepted ' + accepted.id + ': ' + JSON.stringify(acceptedStats));
  }
}

source.levels = source.levels.filter((level) => level.chapter <= 7).concat(generated);
const descriptions = {
  8: {
    fa: 'هشت‌درهشت و هفت‌رنگ؛ دو گرهٔ میانی برای هر رشته، با فاصلهٔ بیشتر، دیوارهای هزارتویی و پوشش کامل صفحه.',
    en: 'Eight-by-eight and seven colours: two checkpoints per strand, more breathing room between knots, maze walls, and full-board paths.',
  },
  9: {
    fa: 'نه‌درنه و هشت‌رنگ؛ سه گرهٔ میانی با فاصلهٔ بیشتر برای هر رشته، گذرگاه‌های باریک و راه‌حل یکتا.',
    en: 'Nine-by-nine and eight colours: three more widely spaced checkpoints per strand, narrow corridors, and one proven solution.',
  },
  10: {
    fa: 'آزمون نهایی ده‌در‌ده با هشت‌رنگ؛ چهار گرهٔ میانی با فاصلهٔ بیشتر برای هر رشته و مسیرهای بلند و پیچیده با راه‌حل یکتا.',
    en: 'The final ten-by-ten trial with eight colours: four more widely spaced checkpoints per strand and long, intricate paths with exactly one solution.',
  },
};
for (const chapter of source.chapters) if (descriptions[chapter.id]) chapter.blurb = descriptions[chapter.id];
if (source.levels.length !== 144) throw new Error('Expected exactly 144 levels after maze generation.');
const late = source.levels.filter((level) => level.chapter >= 8);
if (late.length !== 54 || new Set(late.map(fingerprint)).size !== 54) {
  throw new Error('Late campaign must contain 54 distinct puzzles.');
}
await writeFile(sourcePath, JSON.stringify(source));
const output = [
  '// GENERATED from src/data/levels.source.json by tools/gen-levels.mjs — do not edit by hand.',
  'export const CHAPTERS = ' + JSON.stringify(source.chapters, null, 2) + ';',
  '',
  'export const LEVELS = ' + JSON.stringify(source.levels) + ';',
  '',
].join('\n');
await writeFile(outputPath, output);
console.log('Generated 54 unique maze puzzles. Total campaign: 144 levels.');
for (const chapter of [8, 9, 10]) {
  const rows = quality.filter((row) => row.id.startsWith('c' + chapter + '-'));
  console.log('Chapter ' + chapter + ': ' + rows.length + ' unique puzzles; average walls=' +
    (rows.reduce((sum, row) => sum + row.walls, 0) / rows.length).toFixed(1) +
    ', average turns=' + (rows.reduce((sum, row) => sum + row.turns, 0) / rows.length).toFixed(1) +
    ', average visible knots=' + (rows.reduce((sum, row) => sum + row.dots, 0) / rows.length).toFixed(1));
}

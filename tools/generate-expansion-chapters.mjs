import { readFile, writeFile } from 'node:fs/promises';
import { generateLevel } from '../src/core/generator.js';
import { normalizeLevel } from '../src/core/level.js';
import { createState } from '../src/core/state.js';
import { searchCompletions } from '../src/core/solver.js';

const sourcePath = new URL('../src/data/levels.source.json', import.meta.url);
const outputPath = new URL('../src/data/levels.js', import.meta.url);
const source = JSON.parse(await readFile(sourcePath, 'utf8'));

const newChapters = [
  {
    id: 11,
    name: { fa: 'باغِ فیروزه', en: 'Turquoise Garden' },
    blurb: {
      fa: 'نه‌درنه و شش‌رنگ با دیوارهای باغی؛ مسیرهای بلندتر، گره‌های کم‌تعداد و راه‌حل یکتا.',
      en: 'Nine-by-nine and six colours amid walled garden courts: longer paths, sparse knots, and one proven solution.',
    },
  },
  {
    id: 12,
    name: { fa: 'نگینِ اصفهان', en: 'Jewel of Isfahan' },
    blurb: {
      fa: 'ده‌در‌ده با هفت‌رنگ و کاشی‌های تراش‌خورده؛ اوجِ هنر گره‌چینی با راه‌حل‌های کاملاً یکتا و اثبات‌شده.',
      en: 'Ten-by-ten boards with seven colours and carved tilework: the pinnacle of girih mastery, each uniquely proven.',
    },
  },
];

const configs = [
  {
    chapter: 11,
    w: 9,
    h: 9,
    colors: 6,
    walls: 14,
    minWalls: 11,
    checkpoints: 3,
    prefill: [],
    wallPattern: 'maze',
    budgetMs: 140,
    labelFa: 'باغِ فیروزه',
    labelEn: 'Turquoise Court',
  },
  {
    chapter: 12,
    w: 10,
    h: 10,
    colors: 7,
    walls: 14,
    minWalls: 8,
    checkpoints: 4,
    prefill: [0],
    wallPattern: 'maze',
    budgetMs: 220,
    labelFa: 'نگینِ اصفهان',
    labelEn: 'Isfahan Jewel',
  },
];

const NODE_CAP = 350_000;

const fingerprint = (level) => JSON.stringify({
  w: level.w,
  h: level.h,
  walls: level.walls,
  dots: level.dots,
  solution: level.solution,
});

function turnCount(level) {
  return level.solution.reduce((sum, path) => {
    let turns = 0;
    for (let i = 2; i < path.length; i++) {
      const a = path[i - 2];
      const b = path[i - 1];
      const c = path[i];
      if (b[0] - a[0] !== c[0] - b[0] || b[1] - a[1] !== c[1] - b[1]) turns++;
    }
    return sum + turns;
  }, 0);
}

function pruneDots(level) {
  let candidate = level;
  let removed = 0;
  while (true) {
    const endpointKeys = new Set();
    for (let color = 0; color < candidate.colors; color++) {
      const path = candidate.solution[color];
      endpointKeys.add(`${path[0][0]},${path[0][1]},${color}`);
      endpointKeys.add(`${path.at(-1)[0]},${path.at(-1)[1]},${color}`);
    }
    const removable = candidate.dots
      .map((dot, index) => ({ dot, index }))
      .filter(({ dot }) => !endpointKeys.has(`${dot[0]},${dot[1]},${dot[2]}`))
      .map((item) => ({
        ...item,
        nearest: Math.min(
          ...candidate.dots
            .filter((_, i) => i !== item.index)
            .map((other) => Math.abs(item.dot[0] - other[0]) + Math.abs(item.dot[1] - other[1]))
        ),
      }))
      .sort((a, b) => a.nearest - b.nearest || a.dot[2] - b.dot[2]);

    let dropped = false;
    for (const item of removable) {
      const trial = { ...candidate, dots: candidate.dots.filter((_, i) => i !== item.index) };
      const res = searchCompletions(createState(normalizeLevel(trial)), { limit: 2, nodeCap: NODE_CAP });
      if (res.solutions.length === 1 && res.exhausted) {
        candidate = trial;
        removed++;
        dropped = true;
        break;
      }
    }
    if (!dropped) break;
  }
  return { level: candidate, removed };
}

const toFaDigits = (str) => String(str).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
const baseLevels = source.levels.filter((level) => level.chapter <= 10);
const seen = new Set(baseLevels.map(fingerprint));
const generated = [];

for (const config of configs) {
  for (let number = 1; number <= 18; number++) {
    let accepted = null;
    let stats = null;
    const diag = { noPath: 0, lowWalls: 0, shortPath: 0, dup: 0, lowTurns: 0, multi: 0, cap: 0, zero: 0 };
    for (let attempt = 0; attempt < 220 && !accepted; attempt++) {
      const raw = generateLevel({
        w: config.w,
        h: config.h,
        colors: config.colors,
        wallPattern: config.wallPattern,
        wallCount: config.walls,
        checkpointsPerColor: config.checkpoints,
        prefill: config.prefill,
        seed: 20261224 + config.chapter * 100000 + number * 1000 + attempt,
        budgetMs: config.budgetMs,
      });
      if (!raw) { diag.noPath++; continue; }
      if (raw.walls.length < config.minWalls) { diag.lowWalls++; continue; }

      const minPath = Math.min(...raw.solution.map((path) => path.length));
      if (minPath < 4) { diag.shortPath++; continue; }

      const labelNum = String(number).padStart(2, '0');
      const level = {
        id: `c${config.chapter}-${labelNum}`,
        chapter: config.chapter,
        name: {
          fa: `${config.labelFa} ${toFaDigits(number)}`,
          en: `${config.labelEn} ${labelNum}`,
        },
        w: config.w,
        h: config.h,
        colors: config.colors,
        walls: raw.walls,
        dots: raw.dots,
        solution: raw.solution,
        prefill: raw.prefill || {},
        difficulty: 5,
      };

      const key = fingerprint(level);
      if (seen.has(key)) { diag.dup++; continue; }

      const turns = turnCount(level);
      if (turns < config.w * 2) { diag.lowTurns++; continue; }

      const result = searchCompletions(createState(normalizeLevel(level)), { limit: 2, nodeCap: NODE_CAP });
      if (result.solutions.length !== 1 || !result.exhausted) {
        if (result.solutions.length > 1) diag.multi++;
        else if (!result.exhausted) diag.cap++;
        else diag.zero++;
        continue;
      }

      const pruned = pruneDots(level);
      accepted = pruned.level;
      stats = {
        attempt: attempt + 1,
        walls: accepted.walls.length,
        dots: `${level.dots.length}->${accepted.dots.length}`,
        turns,
        nodes: result.nodes,
      };
      seen.add(fingerprint(accepted));
    }

    if (!accepted) {
      throw new Error(`Failed c${config.chapter}-${number}: ${JSON.stringify(diag)}`);
    }
    generated.push(accepted);
    console.log(`Accepted ${accepted.id}: ${JSON.stringify(stats)}`);
  }
}

source.chapters = source.chapters.filter((ch) => ch.id <= 10).concat(newChapters);
source.levels = baseLevels.concat(generated);

if (source.chapters.length !== 12 || source.levels.length !== 180) {
  throw new Error(`Expected 12 chapters and 180 levels, got ${source.chapters.length} and ${source.levels.length}`);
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
console.log('Done! 12 chapters, 180 uniquely proven levels.');

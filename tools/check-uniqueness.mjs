// Reports exact-solver uniqueness for the campaign or selected chapters.
// Usage: node tools/check-uniqueness.mjs [--strict] [--chapters=8,9,10] [--node-cap=5000000]
import { LEVELS } from '../src/data/levels.js';
import { normalizeLevel } from '../src/core/level.js';
import { createState } from '../src/core/state.js';
import { searchCompletions } from '../src/core/solver.js';

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const chapterArg = args.find((arg) => arg.startsWith('--chapters='));
const selected = chapterArg ? new Set(chapterArg.slice('--chapters='.length).split(',').map(Number).filter(Number.isInteger)) : null;
const capArg = args.find((arg) => arg.startsWith('--node-cap='));
const nodeCap = capArg ? Number(capArg.slice('--node-cap='.length)) : 5_000_000;
if (!Number.isSafeInteger(nodeCap) || nodeCap < 1) throw new Error('Invalid --node-cap value.');

const LIMIT = 3;
const byChapter = new Map();
const multi = [];
const unsolved = [];
const unproven = [];
const levels = LEVELS.filter((level) => !selected || selected.has(level.chapter));

for (const def of levels) {
  const state = createState(normalizeLevel(def));
  const { solutions, exhausted, nodes } = searchCompletions(state, { limit: LIMIT, nodeCap });
  const count = solutions.length;
  const row = byChapter.get(def.chapter) ?? { unique: 0, multiple: 0, unsolved: 0, unproven: 0, total: 0, nodes: 0 };
  row.total++;
  row.nodes += nodes;
  if (count === 0 && exhausted) {
    row.unsolved++;
    unsolved.push(def.id);
  } else if (count === 1 && exhausted) {
    row.unique++;
  } else if (count > 1) {
    row.multiple++;
    multi.push(def.id);
  } else {
    row.unproven++;
    unproven.push(def.id);
  }
  byChapter.set(def.chapter, row);
}

console.log('chapter  unique  multiple  unsolved  unproven  total  nodes');
for (const [chapter, r] of [...byChapter].sort((a, b) => a[0] - b[0])) {
  console.log([chapter, r.unique, r.multiple, r.unsolved, r.unproven, r.total, r.nodes].map(String).join('  '));
}
if (multi.length) console.log('\nLevels with multiple solutions (' + multi.length + '): ' + multi.join(' '));
if (unsolved.length) console.log('\nLevels without a solution (' + unsolved.length + '): ' + unsolved.join(' '));
if (unproven.length) console.log('\nLevels whose uniqueness could not be proven within ' + nodeCap + ' nodes (' + unproven.length + '): ' + unproven.join(' '));
if (strict && (multi.length || unsolved.length || unproven.length)) process.exitCode = 1;

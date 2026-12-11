// Reports how many campaign levels have exactly one solution.
// Usage: node tools/check-uniqueness.mjs [--strict]
//   --strict  exit with an error if any level has more than one solution.
import { LEVELS } from '../src/data/levels.js';
import { normalizeLevel } from '../src/core/level.js';
import { createState } from '../src/core/state.js';
import { countCompletions } from '../src/core/solver.js';

const strict = process.argv.includes('--strict');
const LIMIT = 3;
const byChapter = new Map();
const multi = [];
const unsolved = [];

for (const def of LEVELS) {
  const state = createState(normalizeLevel(def));
  const { count, exhausted } = countCompletions(state, LIMIT, 5_000_000);
  const row = byChapter.get(def.chapter) ?? { unique: 0, multiple: 0, unsolved: 0, total: 0 };
  row.total++;
  if (count === 0) {
    row.unsolved++;
    unsolved.push(`${def.id}${exhausted ? '' : ' (search limit reached)'}`);
  } else if (count === 1) {
    row.unique++;
  } else {
    row.multiple++;
    multi.push(def.id);
  }
  byChapter.set(def.chapter, row);
}

console.log('chapter  unique  multiple  unsolved  total');
for (const [chapter, r] of [...byChapter].sort((a, b) => a[0] - b[0])) {
  console.log(`${String(chapter).padStart(7)}  ${String(r.unique).padStart(6)}  ${String(r.multiple).padStart(8)}  ${String(r.unsolved).padStart(8)}  ${String(r.total).padStart(5)}`);
}
if (multi.length) console.log(`\nLevels with more than one solution (${multi.length}): ${multi.join(' ')}`);
if (unsolved.length) console.log(`\nLevels without a solution: ${unsolved.join(' ')}`);

if (unsolved.length || (strict && multi.length)) process.exitCode = 1;

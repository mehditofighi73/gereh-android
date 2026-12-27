// Difficulty recalibration for campaign chapters 5-12, from exact-solver metrics.
//
// Usage:
//   node tools/difficulty-metrics.mjs              # print metrics + derived difficulties, write nothing
//   node tools/difficulty-metrics.mjs --summary    # chapter summary only
//   node tools/difficulty-metrics.mjs --apply      # write derived difficulty (chapters 5-12 only)
//                                                  # into src/data/levels.source.json, then run
//                                                  # `node tools/gen-levels.mjs` to regenerate levels.js
//   node tools/difficulty-metrics.mjs --node-cap=N # solver node budget per search (default 2,000,000)
//
// Why: chapters 5-12 were all labelled difficulty 5, so the five-pip UI scale
// carried no information inside the late campaign. This script measures every
// level (all 180, chapters 1-4 included for reference) and derives a 1-5
// difficulty for chapters 5-12. Chapters 1-4 are never written: their current
// labels (chapter means 1, 2, 3, 4) already agree with the metric ordering
// (mean score rises chapter over chapter), so there is no clear disagreement
// to fix.
//
// Metrics, per level, from the initial board the player sees (prefill strands
// included, via createState):
//   nodes1  solver nodes to the first completion   (searchCompletions limit 1)
//   nodes2  solver nodes to a second completion or to proving there is none
//           (limit 2); a proven-unique level must exhaust the search space,
//           so nodes2 also measures how tight/forced the puzzle is
//   status  unique (count 1, exhausted) | multi (count >= 2) |
//           capped (node budget hit before either: nodes2 is a lower bound)
//   playable = w*h - walls;  meanPath = mean solution path length;
//   span = mean over colours of the largest Manhattan distance between two
//          dots of that colour (endpoint spread)
//
// Score (higher = harder; solver effort dominates, structure breaks ties,
// notably among capped 10x10 levels whose node counts saturate):
//   S = 0.7*log10(1+nodes2) + 0.3*log10(1+nodes1)
//     + 0.01*playable + 0.08*colors + 0.05*meanPath + 0.03*span
//     + 0.20 if proven unique + 0.25 if capped
//
// From score to pips (chapters 5-12 only):
//   1. Chapter mean scores are made non-decreasing with weighted isotonic
//      regression (pool-adjacent-violators). Raw means dip at chapter 7
//      (same 7x7/6-colour boards as chapters 5-6) and at chapter 11 (9x9/6
//      colours after chapter 10's 10x10/7), so those chapters pool with
//      their predecessor instead of the label scale going backwards.
//   2. Chapter target T = 4.00 + 0.34 * (isotonicMean - isotonicMeanCh5).
//      The 4.00 anchor keeps chapter 5 continuous with chapter 4's current
//      mean of 4; the slope compresses the ~3 score units from chapter 5 to
//      chapter 12 into about one pip, since the scale tops out at 5.
//   3. difficulty = clamp(round(T + clamp(0.45*z, -1, 1)), 1, 5), where z is
//      the level's score standardised within its chapter (1 sd ~ half a pip).
//      Within a chapter, difficulty is therefore non-decreasing in score.
//   4. A minimal repair pass guarantees the rounded chapter means are still
//      non-decreasing: while a chapter mean is below its predecessor's, bump
//      that chapter's highest-score level that is still below 5 (any such
//      adjustments are printed).
//
// Caveats: solver node counts depend on the solver's colour/neighbour order,
// so S is a comparative signal inside this catalogue, not an absolute measure
// of human difficulty. Capped levels (mostly chapter 10 at the default cap)
// have nodes2 as a lower bound and get the +0.25 capped term instead of a
// proven-uniqueness term. Runtime is a few seconds for all 180 levels.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeLevel } from '../src/core/level.js';
import { createState } from '../src/core/state.js';
import { searchCompletions } from '../src/core/solver.js';

export const DEFAULT_NODE_CAP = 2_000_000;
export const RECALIBRATED_CHAPTERS = [5, 6, 7, 8, 9, 10, 11, 12];
export const TARGET_ANCHOR = 4.0; // chapter 5 target mean difficulty
export const TARGET_SLOPE = 0.34; // pips per unit of isotonic chapter-mean score
export const WITHIN_CHAPTER_WEIGHT = 0.45; // pips per within-chapter standard deviation

/** Composite difficulty score from raw metrics; see header for the formula. */
export function scoreFromMetrics(m) {
  return (
    0.7 * Math.log10(1 + m.nodes2) +
    0.3 * Math.log10(1 + m.nodes1) +
    0.01 * m.playable +
    0.08 * m.colors +
    0.05 * m.meanPath +
    0.03 * m.span +
    (m.status === 'unique' ? 0.2 : 0) +
    (m.status === 'capped' ? 0.25 : 0)
  );
}

/** Solver + structural metrics for one level definition. */
export function levelMetrics(def, nodeCap = DEFAULT_NODE_CAP) {
  const state = createState(normalizeLevel(def));
  const first = searchCompletions(state, { limit: 1, nodeCap });
  const second = searchCompletions(state, { limit: 2, nodeCap });
  const count = second.solutions.length;
  const status = count >= 2 ? 'multi' : second.exhausted ? 'unique' : 'capped';

  const dotsByColor = Array.from({ length: def.colors }, () => []);
  for (const [x, y, color] of def.dots) dotsByColor[color].push([x, y]);
  let spanTotal = 0;
  for (const dots of dotsByColor) {
    let span = 0;
    for (const [x1, y1] of dots) {
      for (const [x2, y2] of dots) span = Math.max(span, Math.abs(x1 - x2) + Math.abs(y1 - y2));
    }
    spanTotal += span;
  }

  const metrics = {
    id: def.id,
    chapter: def.chapter,
    w: def.w,
    h: def.h,
    colors: def.colors,
    walls: def.walls.length,
    dots: def.dots.length,
    playable: def.w * def.h - def.walls.length,
    meanPath: def.solution.reduce((sum, path) => sum + path.length, 0) / def.colors,
    span: spanTotal / def.colors,
    prefillCells: Object.values(def.prefill || {}).reduce((sum, path) => sum + path.length, 0),
    nodes1: first.nodes,
    nodes2: second.nodes,
    count,
    status,
    current: def.difficulty,
  };
  metrics.score = scoreFromMetrics(metrics);
  return metrics;
}

/**
 * Weighted isotonic regression (pool-adjacent-violators): the non-decreasing
 * sequence closest to `values`. Returns fitted values in the same order.
 */
export function isotonicFit(values, weights) {
  const blocks = values.map((value, i) => ({ value, weight: weights[i], size: 1 }));
  for (let i = 0; i < blocks.length - 1; ) {
    if (blocks[i].value <= blocks[i + 1].value) {
      i++;
      continue;
    }
    const a = blocks[i];
    const b = blocks[i + 1];
    blocks.splice(i, 2, {
      value: (a.value * a.weight + b.value * b.weight) / (a.weight + b.weight),
      weight: a.weight + b.weight,
      size: a.size + b.size,
    });
    if (i > 0) i--;
  }
  const fitted = [];
  for (const block of blocks) for (let k = 0; k < block.size; k++) fitted.push(block.value);
  return fitted;
}

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

/**
 * Derive 1-5 difficulties for chapters 5-12 from metric rows
 * ({ id, chapter, score }). Returns { derived: Map(id -> difficulty),
 * chapters: Map(chapter -> { meanScore, isotonicMean, target, meanDifficulty }),
 * adjustments: [levelIds bumped by the monotonicity repair pass] }.
 */
export function deriveDifficulties(rows) {
  const byChapter = new Map(
    RECALIBRATED_CHAPTERS.map((ch) => [ch, rows.filter((r) => r.chapter === ch)]),
  );
  for (const [ch, levels] of byChapter) {
    if (!levels.length) throw new Error(`No levels found for chapter ${ch}.`);
  }
  const meanScores = RECALIBRATED_CHAPTERS.map((ch) => mean(byChapter.get(ch).map((r) => r.score)));
  const isotonicMeans = isotonicFit(
    meanScores,
    RECALIBRATED_CHAPTERS.map((ch) => byChapter.get(ch).length),
  );

  const derived = new Map();
  const chapters = new Map();
  RECALIBRATED_CHAPTERS.forEach((ch, i) => {
    const levels = byChapter.get(ch);
    const target = TARGET_ANCHOR + TARGET_SLOPE * (isotonicMeans[i] - isotonicMeans[0]);
    const sd = Math.sqrt(mean(levels.map((r) => (r.score - meanScores[i]) ** 2))) || 1;
    for (const row of levels) {
      const z = (row.score - meanScores[i]) / sd;
      derived.set(row.id, clamp(Math.round(target + clamp(WITHIN_CHAPTER_WEIGHT * z, -1, 1)), 1, 5));
    }
    chapters.set(ch, { meanScore: meanScores[i], isotonicMean: isotonicMeans[i], target });
  });

  // Repair pass: rounded chapter means must be non-decreasing.
  const adjustments = [];
  const chapterMeanDifficulty = (ch) => mean(byChapter.get(ch).map((r) => derived.get(r.id)));
  for (let guard = 0; guard < 1000; guard++) {
    const dip = RECALIBRATED_CHAPTERS.slice(1).find(
      (ch, i) => chapterMeanDifficulty(ch) < chapterMeanDifficulty(RECALIBRATED_CHAPTERS[i]) - 1e-9,
    );
    if (dip === undefined) break;
    const candidate = byChapter
      .get(dip)
      .filter((r) => derived.get(r.id) < 5)
      .sort((a, b) => b.score - a.score)[0];
    if (!candidate) throw new Error(`Cannot make chapter ${dip} mean non-decreasing: all levels at 5.`);
    derived.set(candidate.id, derived.get(candidate.id) + 1);
    adjustments.push(candidate.id);
  }
  for (const ch of RECALIBRATED_CHAPTERS) chapters.get(ch).meanDifficulty = chapterMeanDifficulty(ch);
  return { derived, chapters, adjustments };
}

function distribution(values) {
  return [1, 2, 3, 4, 5].map((v) => values.filter((x) => x === v).length).join('/');
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const summaryOnly = args.includes('--summary');
  const capArg = args.find((arg) => arg.startsWith('--node-cap='));
  const nodeCap = capArg ? Number(capArg.slice('--node-cap='.length)) : DEFAULT_NODE_CAP;
  if (!Number.isSafeInteger(nodeCap) || nodeCap < 1) throw new Error('Invalid --node-cap value.');

  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const sourcePath = resolve(root, 'src/data/levels.source.json');
  const source = JSON.parse(await readFile(sourcePath, 'utf8'));

  const started = Date.now();
  const rows = source.levels.map((def) => levelMetrics(def, nodeCap));
  const { derived, chapters, adjustments } = deriveDifficulties(rows);
  for (const row of rows) row.derived = derived.get(row.id) ?? null;

  if (!summaryOnly) {
    console.log(
      'id      ch board colors walls dots playable meanPath span prefill nodes1    nodes2    status score current derived',
    );
    for (const r of rows) {
      console.log(
        [
          r.id.padEnd(7),
          String(r.chapter).padStart(2),
          `${r.w}x${r.h}`.padEnd(5),
          String(r.colors).padStart(6),
          String(r.walls).padStart(5),
          String(r.dots).padStart(4),
          String(r.playable).padStart(8),
          r.meanPath.toFixed(1).padStart(8),
          r.span.toFixed(1).padStart(4),
          String(r.prefillCells).padStart(7),
          String(r.nodes1).padStart(9),
          String(r.nodes2).padStart(9),
          r.status.padEnd(6),
          r.score.toFixed(2).padStart(5),
          String(r.current).padStart(7),
          r.derived === null ? '      -' : String(r.derived).padStart(7),
        ].join(' '),
      );
    }
    console.log('');
  }

  console.log(`Node cap ${nodeCap.toLocaleString('en-US')} per search; ${rows.length} levels in ${Date.now() - started} ms.`);
  console.log('ch  n  meanScore isotonic target  unique/multi/capped  current mean (dist 1/2/3/4/5)  derived mean (dist)');
  for (let ch = 1; ch <= 12; ch++) {
    const levels = rows.filter((r) => r.chapter === ch);
    const info = chapters.get(ch);
    const statusCounts = ['unique', 'multi', 'capped']
      .map((s) => levels.filter((r) => r.status === s).length)
      .join('/');
    const current = levels.map((r) => r.current);
    const derivedValues = levels.map((r) => r.derived).filter((v) => v !== null);
    console.log(
      [
        String(ch).padStart(2),
        String(levels.length).padStart(3),
        mean(levels.map((r) => r.score)).toFixed(2).padStart(9),
        (info ? info.isotonicMean.toFixed(2) : '-').padStart(8),
        (info ? info.target.toFixed(2) : '-').padStart(6),
        statusCounts.padStart(19),
        `${mean(current).toFixed(2)} (${distribution(current)})`.padStart(30),
        derivedValues.length
          ? `${mean(derivedValues).toFixed(2)} (${distribution(derivedValues)})`.padStart(20)
          : 'unchanged'.padStart(20),
      ].join(' '),
    );
  }
  console.log(
    adjustments.length
      ? `Monotonicity repair bumped: ${adjustments.join(', ')}`
      : 'Monotonicity repair: no adjustments needed.',
  );

  if (apply) {
    let changed = 0;
    for (const def of source.levels) {
      if (!derived.has(def.id)) continue; // chapters 1-4 are never written
      if (def.difficulty !== derived.get(def.id)) changed++;
      def.difficulty = derived.get(def.id);
    }
    // The source file is compact single-line JSON; stringify preserves its
    // formatting and key order, so only difficulty values change.
    await writeFile(sourcePath, JSON.stringify(source));
    console.log(`Applied derived difficulty to chapters 5-12 (${changed} levels changed).`);
    console.log('Now run: node tools/gen-levels.mjs');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}

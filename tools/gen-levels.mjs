import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = resolve(root, 'src/data/levels.source.json');
const outputPath = resolve(root, 'src/data/levels.js');
const source = JSON.parse(await readFile(sourcePath, 'utf8'));

if (!Array.isArray(source.chapters) || !Array.isArray(source.levels)) {
  throw new Error('Level source must contain chapters and levels arrays.');
}
if (source.chapters.length !== 12 || source.levels.length !== 180) {
  throw new Error('Expected exactly twelve chapters and one hundred eighty campaign levels.');
}

const output = [
  '// GENERATED from src/data/levels.source.json by tools/gen-levels.mjs — do not edit by hand.',
  'export const CHAPTERS = ' + JSON.stringify(source.chapters, null, 2) + ';',
  '',
  'export const LEVELS = ' + JSON.stringify(source.levels) + ';',
  '',
].join('\n');

if (process.argv.includes('--check')) {
  const current = await readFile(outputPath, 'utf8');
  if (current !== output) throw new Error('src/data/levels.js is stale. Run: node tools/gen-levels.mjs');
  console.log('Level catalogue is reproducible and up to date.');
} else {
  await writeFile(outputPath, output);
  console.log('Generated 180 campaign levels across twelve chapters.');
}

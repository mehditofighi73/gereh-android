import { appendFile, readFile } from 'node:fs/promises';
import { getAndroidVersionMetadata } from './android-version.mjs';

const versionSource = await readFile(new URL('../src/version.js', import.meta.url), 'utf8');
const match = versionSource.match(/export const VERSION = ['"]([^'"]+)['"]/);
if (!match) throw new Error('Could not read VERSION from src/version.js.');
const metadata = getAndroidVersionMetadata(match[1]);
if (!process.env.GITHUB_ENV) throw new Error('GITHUB_ENV is not available.');
await appendFile(process.env.GITHUB_ENV, 'GEREH_VERSION_NAME=' + metadata.versionName + '\n');
await appendFile(process.env.GITHUB_ENV, 'GEREH_VERSION_CODE=' + metadata.versionCode + '\n');
console.log('Prepared release metadata for ' + metadata.versionName + ' (' + metadata.versionCode + ').');

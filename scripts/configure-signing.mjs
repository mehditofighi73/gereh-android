import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const gradlePath = resolve('android/app/build.gradle');
const keystorePath = process.argv[2];
if (!keystorePath) throw new Error('Expected the generated keystore path as the first argument.');
let gradle = await readFile(gradlePath, 'utf8');
if (!gradle.includes('signingConfigs')) {
  gradle = gradle.replace('android {', `android {\n    signingConfigs {\n        release {\n            storeFile file(System.getenv('GEREH_KEYSTORE_FILE'))\n            storePassword System.getenv('GEREH_KEYSTORE_PASSWORD')\n            keyAlias System.getenv('GEREH_KEY_ALIAS')\n            keyPassword System.getenv('GEREH_KEY_PASSWORD')\n        }\n    }`);
  gradle = gradle.replace(/buildTypes\s*\{\s*release\s*\{/, match => `${match}\n            signingConfig signingConfigs.release`);
}
await writeFile(gradlePath, gradle);

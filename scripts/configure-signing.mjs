import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const gradlePath = resolve('android/app/build.gradle');
const packagePath = resolve('package.json');
const keystorePath = process.argv[2];
if (!keystorePath) throw new Error('Expected the generated keystore path as the first argument.');
const packageJson = JSON.parse(await readFile(packagePath, 'utf8'));
const versionMatch = /^(\d+)\.(\d+)\.(\d+)$/.exec(packageJson.version || '');
if (!versionMatch) throw new Error(`Invalid app version in package.json: ${packageJson.version}`);
const [, majorText, minorText, patchText] = versionMatch;
const [major, minor, patch] = [majorText, minorText, patchText].map(Number);
// Stable monotonic Android version code: 1.0.0 -> 10000, 1.1.0 -> 10100.
const versionCode = major * 10000 + minor * 100 + patch;
if (!Number.isSafeInteger(versionCode) || versionCode < 1 || versionCode > 2100000000) {
  throw new Error(`Android versionCode is out of range: ${versionCode}`);
}
let gradle = await readFile(gradlePath, 'utf8');

if (!gradle.includes('signingConfigs.release')) {
  const signingBlock = `signingConfigs {
        release {
            storeFile file(System.getenv('GEREH_KEYSTORE_FILE'))
            storeType "PKCS12"
            storePassword System.getenv('GEREH_KEYSTORE_PASSWORD')
            keyAlias System.getenv('GEREH_KEY_ALIAS')
            keyPassword System.getenv('GEREH_KEY_PASSWORD')
        }
    }`;
  if (gradle.includes('signingConfigs {')) {
    gradle = gradle.replace('signingConfigs {', `signingConfigs {\n        release {\n            storeFile file(System.getenv('GEREH_KEYSTORE_FILE'))\n            storeType "PKCS12"\n            storePassword System.getenv('GEREH_KEYSTORE_PASSWORD')\n            keyAlias System.getenv('GEREH_KEY_ALIAS')\n            keyPassword System.getenv('GEREH_KEY_PASSWORD')\n        }`);
  } else {
    gradle = gradle.replace('android {', `android {\n    ${signingBlock}`);
  }
  gradle = gradle.replace(/buildTypes\s*\{\s*release\s*\{/, match => `${match}\n            signingConfig signingConfigs.release`);
}

gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
gradle = gradle.replace(/versionName\s+['"][^'"]+['"]/, `versionName "${packageJson.version}"`);
if (!gradle.includes('signingConfig signingConfigs.release')) throw new Error('Could not attach the release signing config to the release build type.');
if (!gradle.includes(`versionCode ${versionCode}`) || !gradle.includes(`versionName "${packageJson.version}"`)) {
  throw new Error('Could not set Android version metadata from package.json.');
}
await writeFile(gradlePath, gradle);

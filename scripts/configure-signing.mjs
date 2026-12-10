import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const gradlePath = resolve('android/app/build.gradle');
const packagePath = resolve('package.json');
const keystorePath = process.argv[2];
if (!keystorePath) throw new Error('Expected the generated keystore path as the first argument.');

const pkg = JSON.parse(await readFile(packagePath, 'utf8'));
const versionMatch = /^(\d+)\.(\d+)\.(\d+)$/.exec(pkg.version || '');
if (!versionMatch) throw new Error('package.json must contain a stable semantic version (major.minor.patch).');
const [, major, minor, patch] = versionMatch.map(Number);
const versionCode = major * 10000 + minor * 100 + patch;
if (!Number.isSafeInteger(versionCode) || versionCode < 1) throw new Error('Derived Android versionCode is invalid.');
const versionName = pkg.version;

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
    if (!gradle.includes('android {')) throw new Error('Could not find the Android Gradle configuration block.');
    gradle = gradle.replace('android {', `android {\n    ${signingBlock}`);
  }
}

const releaseBuildType = /buildTypes\s*\{\s*release\s*\{/;
if (!/buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?signingConfig\s+signingConfigs\.release/.test(gradle)) {
  if (!releaseBuildType.test(gradle)) throw new Error('Could not find the release build type in android/app/build.gradle.');
  gradle = gradle.replace(releaseBuildType, (match) => `${match}\n            signingConfig signingConfigs.release`);
}

if (!/versionCode\s+\d+/.test(gradle)) throw new Error('Could not find versionCode in android/app/build.gradle.');
if (!/versionName\s+['"][^'"]+['"]/.test(gradle)) throw new Error('Could not find versionName in android/app/build.gradle.');
gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
gradle = gradle.replace(/versionName\s+['"][^'"]+['"]/, `versionName "${versionName}"`);

if (!/buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?signingConfig\s+signingConfigs\.release/.test(gradle)) {
  throw new Error('Could not attach the release signing config to the release build type.');
}
if (!gradle.includes(`versionCode ${versionCode}`) || !gradle.includes(`versionName "${versionName}"`)) {
  throw new Error('Could not set Android version metadata.');
}
await writeFile(gradlePath, gradle);

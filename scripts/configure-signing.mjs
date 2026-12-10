import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const gradlePath = resolve('android/app/build.gradle');
const keystorePath = process.argv[2];
if (!keystorePath) throw new Error('Expected the generated keystore path as the first argument.');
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

gradle = gradle.replace(/versionCode\s+\d+/, 'versionCode 100');
gradle = gradle.replace(/versionName\s+['\"][^'\"]+['\"]/, 'versionName "1.0.0"');
if (!gradle.includes('signingConfig signingConfigs.release')) throw new Error('Could not attach the release signing config to the release build type.');
if (!gradle.includes('versionCode 100') || !gradle.includes('versionName "1.0.0"')) throw new Error('Could not set the Android version metadata.');
await writeFile(gradlePath, gradle);

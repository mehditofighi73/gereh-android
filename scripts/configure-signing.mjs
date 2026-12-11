import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { getAndroidVersionMetadata } from './android-version.mjs';

const gradlePath = resolve('android/app/build.gradle');
const keystorePath = process.argv[2];
if (!keystorePath) throw new Error('Expected the generated keystore path as the first argument.');
let gradle = await readFile(gradlePath, 'utf8');

const versionSource = await readFile(resolve('src/version.js'), 'utf8');
const versionMatch = versionSource.match(/export const VERSION = ['"]([^'"]+)['"]/);
if (!versionMatch) throw new Error('Could not read the app version from src/version.js.');
const metadata = getAndroidVersionMetadata(versionMatch[1]);

if (!gradle.includes('signingConfigs.release')) {
  const signingBlock = [
    'signingConfigs {',
    '        release {',
    "            storeFile file(System.getenv('GEREH_KEYSTORE_FILE'))",
    '            storeType "PKCS12"',
    "            storePassword System.getenv('GEREH_KEYSTORE_PASSWORD')",
    "            keyAlias System.getenv('GEREH_KEY_ALIAS')",
    "            keyPassword System.getenv('GEREH_KEY_PASSWORD')",
    '        }',
    '    }',
  ].join('\n');
  if (gradle.includes('signingConfigs {')) {
    gradle = gradle.replace('signingConfigs {', [
      'signingConfigs {',
      '        release {',
      "            storeFile file(System.getenv('GEREH_KEYSTORE_FILE'))",
      '            storeType "PKCS12"',
      "            storePassword System.getenv('GEREH_KEYSTORE_PASSWORD')",
      "            keyAlias System.getenv('GEREH_KEY_ALIAS')",
      "            keyPassword System.getenv('GEREH_KEY_PASSWORD')",
      '        }',
    ].join('\n'));
  } else {
    gradle = gradle.replace('android {', 'android {\n    ' + signingBlock);
  }
  gradle = gradle.replace(/buildTypes\s*\{\s*release\s*\{/, match => match + '\n            signingConfig signingConfigs.release');
}

gradle = gradle.replace(/versionCode\s+\d+/, 'versionCode ' + metadata.versionCode);
gradle = gradle.replace(/versionName\s+['"][^'"]+['"]/, 'versionName "' + metadata.versionName + '"');
if (!gradle.includes('signingConfig signingConfigs.release')) throw new Error('Could not attach the release signing config to the release build type.');
if (!gradle.includes('versionCode ' + metadata.versionCode) || !gradle.includes('versionName "' + metadata.versionName + '"')) {
  throw new Error('Could not set the Android version metadata.');
}
await writeFile(gradlePath, gradle);
console.log('Configured signed Android release ' + metadata.versionName + ' (versionCode ' + metadata.versionCode + ').');

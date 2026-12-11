import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const gradlePath = resolve('android/app/build.gradle');
const keystorePath = process.argv[2];
if (!keystorePath) throw new Error('Expected the generated keystore path as the first argument.');
let gradle = await readFile(gradlePath, 'utf8');

const versionSource = await readFile(resolve('src/version.js'), 'utf8');
const versionMatch = versionSource.match(/export const VERSION = ['"]([0-9]+)\.([0-9]+)\.([0-9]+)['"]/);
if (!versionMatch) throw new Error('Could not read a semantic app version from src/version.js.');
const [, majorText, minorText, patchText] = versionMatch;
const versionName = `${majorText}.${minorText}.${patchText}`;
const versionCode = Number(majorText) * 10000 + Number(minorText) * 100 + Number(patchText);
if (!Number.isSafeInteger(versionCode) || versionCode < 1) throw new Error('Calculated Android versionCode is invalid.');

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
  gradle = gradle.replace(/buildTypes\\s*\\{\\s*release\\s*\\{/, match => `${match}\n            signingConfig signingConfigs.release`);
}

gradle = gradle.replace(/versionCode\\s+\\d+/, `versionCode ${versionCode}`);
gradle = gradle.replace(/versionName\\s+['"][^'"]+['"]/, `versionName "${versionName}"`);
if (!gradle.includes('signingConfig signingConfigs.release')) throw new Error('Could not attach the release signing config to the release build type.');
if (!gradle.includes(`versionCode ${versionCode}`) || !gradle.includes(`versionName "${versionName}"`)) {
  throw new Error('Could not set the Android version metadata.');
}
await writeFile(gradlePath, gradle);
console.log(`Configured signed Android release ${versionName} (versionCode ${versionCode}).`);

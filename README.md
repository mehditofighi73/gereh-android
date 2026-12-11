# gereh — گره

**A Persian geometric puzzle, shaped by traditional tilework.**

Gereh is an offline-first, bilingual puzzle game built with HTML Canvas and packaged as a native Android app with Capacitor. The original game engine remains dependency-light; the Android shell adds native lifecycle handling, a launch splash screen, status-bar integration and optional haptic feedback.

## Game

- 60 curated levels across five chapters.
- Daily seeded puzzle, streak tracking, and a free-play workbench.
- Undo, redo, hints, move/time tracking, and three-star records.
- Persian (RTL) and English (LTR), dark and parchment themes.
- Eight achievements and XP progression.
- Local-only progress with JSON backup and restore.
- Optional sound and haptic feedback; no account or server required.

## Run locally

Requires Node.js 22 or later.

```bash
npm install
npm test
python3 -m pip install --user CairoSVG
python3 scripts/generate-pwa-icons.py
npm run build
python3 -m http.server 8080 --directory dist
```

Open `http://localhost:8080`.

## Level data

The 60 authored puzzle layouts live in `src/data/levels.json`. Regenerate the runtime module with `npm run levels:generate`; verify it is in sync with `npm run levels:check`. The generator validates chapter count, unique IDs, endpoints and solution path geometry.

## Android development

Requires Android Studio / Android SDK and JDK 21.

```bash
npm install
npm run build
npx cap add android
npx cap sync android
npx cap open android
```

Package ID: `app.gereh.puzzle`  
App name: `gereh`

## Official Android release

GitHub Actions builds a signed release APK only when a `v*` tag is pushed (or the workflow is manually run against a release tag). Release signing secrets are required:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Base64-encoded release keystore |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Signing key alias |
| `ANDROID_KEY_PASSWORD` | Signing key password |

Never commit the keystore or passwords. Keep a secure offline backup of the keystore: future Android updates must use the same signing identity.

After configuring the secrets, create a release:

```bash
git tag v1.0.0
git push origin v1.0.0
```

The workflow verifies the APK signature, calculates SHA-256, and attaches both files to the GitHub Release.

## Project structure

```text
src/core/          Puzzle rules, daily puzzle generation, validation, achievements
src/render/        Canvas renderer and themes
src/data/          Canonical level JSON and generated runtime module
src/app.js         Screens, game loop, menus and interactions
src/store.js       Local progress, settings and backup/restore
src/native.js      Capacitor lifecycle, splash, status bar and haptics
assets/            App icon
tools/             Level-data generator and validator
tools/             Level-data generator and validator
scripts/           PWA/Android icon generation and Gradle release signing init script
.github/workflows/ CI and Android release automation
```

## License

MIT. Vazirmatn is bundled at build time from the @fontsource/vazirmatn package under the SIL Open Font License.

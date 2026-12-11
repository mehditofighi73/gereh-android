# gereh — گره

**A Persian geometric puzzle, shaped by traditional tilework.**

Gereh is an offline-first, bilingual puzzle game built with HTML Canvas and packaged as a native Android app with Capacitor. The original game engine remains dependency-light; the Android shell adds native lifecycle handling, a launch splash screen, status-bar integration and optional haptic feedback.

## Game

- 60 handcrafted-by-generator levels across five chapters.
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
npm run build
python3 -m http.server 8080 --directory dist
```

Open `http://localhost:8080`.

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

GitHub Actions builds a signed release APK when a `v*` tag is pushed or the **Android Release** workflow is run manually. Release signing secrets are required:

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
src/core/          Puzzle rules, level generation, validation, achievements
src/render/        Canvas renderer and themes
src/data/          60 generated levels
src/app.js         Screens, game loop, menus and interactions
src/store.js       Local progress, settings and backup/restore
src/native.js      Capacitor lifecycle, splash, status bar and haptics
assets/            App icon
scripts/           Static build and Android signing configuration
.github/workflows/ CI and Android release automation
```

## License

MIT. Vazirmatn is bundled at build time from the @fontsource/vazirmatn package under the SIL Open Font License.
## Development and maintenance

- Campaign source data lives in `tools/levels.source.json`. Regenerate `src/data/levels.js` with `npm run levels:generate`; verify it is in sync with `npm run levels:check`.
- `npm run build` generates the PWA PNG icons, builds the Vite bundle, and stamps the service-worker cache with `src/version.js`. The icon step requires Python 3 plus Pillow and CairoSVG (`python3 -m pip install Pillow CairoSVG`).
- The PWA service worker is web-only. Capacitor's native Android WebView does not register it; native app updates are delivered with the signed APK.
- Official Android releases are tag-only. Create a tag matching `src/version.js` (for example, `v1.0.3`); release signing is applied through `scripts/release-signing.init.gradle`, without rewriting generated Gradle files.

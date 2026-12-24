# gereh — گره

**A Persian geometric puzzle, shaped by traditional tilework.**

Gereh is an offline-first, bilingual puzzle game built with HTML Canvas and packaged as a native Android app with Capacitor. The game engine remains dependency-light; the Android shell adds native lifecycle handling, splash-screen integration, status-bar integration, optional haptic feedback, and a GitHub-release APK updater.

## Game

- **Gereh 2.0 — My Knotwork World ("جهان گره‌های من")**: infinite pan/zoom canvas with viewport culling, 60 interlocking Persian geometric tiles across 5 collections, 6 Persian palettes, background/line-style/density/frame customization, growth replay, saved named artworks, high-res PNG export, and native Android sharing.
- **Knot Workshop ("کارگاه گره")**: converts any solved board into a 4-stage living Persian architectural artwork (solved lines, symmetry/fold, tessellation, finished glazed piece) with compass guides, personal gallery saves, and PNG export.
- **Live Puzzles ("معماهای زنده")**: deterministic puzzle generator by difficulty (`calm`, `balanced`, `master`) and wall pattern with duplicate fingerprinting, mandatory `validateLevel` check, and bounded uniqueness verification.
- **Offline Daily Calendar & Archive**: timezone-safe local Y-M-D monthly calendar grid, streak tracking, personal bests, and playable past-60-day archive.
- **Missions, Extended Achievements & Visual Chapter Map**: offline daily/weekly missions, Gereh 2.0 skill/knotwork/mirror/live badges (preserving all 15 legacy badges and exact XP math), and chapter progression map.
- 180 campaign levels across twelve chapters.
- Mirror Symmetry mode (9 introductory puzzles across Full, Complete-the-Half, and Combined variants with vertical and horizontal grid-space axes).
- Interactive 3-step onboarding tutorial (connect, fill every tile, retrace/undo) with skip and replay from Help/Settings.
- Color accessibility mode with 12 distinct, prefix-stable strand patterns and start/end dot cues across all themes, plus explicit Reduced Motion setting.
- Live Shamsa Studio kaleidoscope weaver, Heritage Tilework Gallery, and victory medallion export.
- Undo, redo, hints, move/time tracking, Zen mode, and three-star records.
- Persian (RTL) and English (LTR), dark, parchment, and unlockable themes.
- Three synthesized Persian voices (Oud, Santur, Chime) with dedicated cues for selection, achievements, hard wins, and knotwork piece unlocks.
- Local-only progress with backward-compatible schema-1 JSON backup, restore, and legacy migration.
- Optional sound and haptic feedback; no account or server required.

## Run locally

Requires Node.js 22.x, Python 3, and the Pillow and CairoSVG Python packages.

```bash
npm install
python3 -m pip install Pillow CairoSVG
python3 scripts/generate-android-icons.py --pwa-only
npm test
npm run build
python3 -m http.server 8080 --directory dist
```

Open `http://localhost:8080`.

## Level source

The canonical, editable level catalogue is `src/data/levels.source.json`. The runtime module `src/data/levels.js` is generated from that source:

```bash
npm run levels:generate
npm run levels:check
```

The generator compiles the authored catalogue; it does not invent or randomize new level designs. Daily puzzles use the separate runtime generator in `src/core/generator.js`.

## Android development

Requires Android Studio / Android SDK and JDK 21.

```bash
npm run build
npx cap add android
npx cap sync android
python3 scripts/generate-android-icons.py
npx cap open android
```

Package ID: `app.gereh.puzzle`  
App name: `gereh`

## Official Android release

A signed release APK is built only when a `v*` Git tag is pushed. Release signing uses the existing PKCS12 keystore and the repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`. Never commit the keystore or passwords. Keep a secure offline backup: future Android updates must use the same signing identity.

The workflow configures the generated Capacitor project through `scripts/release-signing.init.gradle` and `scripts/patch-android-updater.mjs`; it does not rewrite generated `android/app/build.gradle` text. It verifies the APK signature and publishes a SHA-256 checksum with the GitHub Release. The About screen checks the latest stable GitHub Release, downloads its exact APK asset with Android DownloadManager, and opens the Android package installer. Android requires the user to allow installs from this app once and confirm the installation; silent installation is not permitted for ordinary apps.

```bash
git tag vX.Y.Z
git push origin vX.Y.Z
```

## Project structure

```text
src/core/          Puzzle rules, runtime daily generator, validation, achievements
src/render/        Canvas renderer and themes
src/data/          Canonical level JSON and generated runtime catalogue
src/app.js         Screens, game loop, menus and interactions
src/store.js       Local progress, settings and validated backup/restore
src/native.js      Capacitor lifecycle, splash, status bar and haptics
assets/            Source app icon
public/            PWA manifest, versioned offline shell and generated icons
scripts/           Android/PWA icon generation and Gradle release signing
tools/             Reproducible campaign-level catalogue generator
.github/workflows/ CI and tag-only Android release automation
```

## License

MIT. Vazirmatn is bundled at build time from the @fontsource/vazirmatn package under the SIL Open Font License.

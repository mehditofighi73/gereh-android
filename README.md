# gereh — گره

[فارسی](README.fa.md) · **English**

**A Persian geometric puzzle, shaped by traditional tilework.**

Gereh is an offline-first, bilingual (Persian RTL / English LTR) puzzle game built with HTML Canvas and packaged as a native Android app with Capacitor. Connect matching knots and fill every tile. No account, no server, no ads, no tracking — progress stays on the device.

Current release: **v2.8.1** — [download the signed Android APK](https://github.com/mehditofighi73/gereh-android/releases/latest)

## Game

- **Campaign**: 180 levels across 12 chapters (4×4 to 10×10), walls, prefilled strands, stars, time/move tracking, undo/redo, Zen mode. Every level is solver-verified, no two levels duplicate each other even under rotation, reflection or colour permutation, and chapter difficulty is calibrated with solver metrics.
- **Four-tab home** (Home, Games, Create, Me): the main game is one tap away, everything else is grouped, nothing removed. Calm header (language + settings), WCAG AA text contrast in all five themes.
- **Mirror Symmetry**: 24 puzzles across Full, Complete-the-Half and Combined variants, each with a unique solution.
- **Over-and-Under Bridge pack**: 12 levels where strands cross on bridge cells, each with exactly one solution.
- **Daily Calendar & Archive**: true Jalali calendar in Persian, Gregorian in English; streaks, personal bests and a playable 60-day archive.
- **Live Puzzles**: deterministic generator by difficulty and wall pattern, with duplicate fingerprinting and bounded uniqueness verification.
- **My Knotwork World ("جهان گره‌های من")**: pan/zoom canvas, 60 Persian geometric tiles in 5 collections, 6 palettes, customisation, saved artworks, high-res PNG export and native sharing.
- **Knot Workshop ("کارگاه گره")**: turns a solved board into a 4-stage living architectural artwork with PNG export.
- **Shamsa Studio**: live kaleidoscope weaver. **Sandbox** free board, **Heritage Tilework Gallery**, victory medallion export.
- **Knowledge Assist**: 300 questions in 10 categories; a correct answer completes part of the knot. Hints are always available but cap that attempt at two stars.
- **Progression**: XP, levels and ranks, daily/weekly missions, achievements, rewards and themes, daily streak.
- **Accessibility**: colour-blind mode with strand patterns and symbols, reduced-motion setting, synthesized Oud/Santur/Chime voices, optional haptics.
- **Backup**: local-only progress with validated JSON backup/restore and an automatic restore point before importing.
- **Automatic updates (Android)**: background release checks, new-version notification, parallel ranged download with resume and live speed/percentage in the notification, Home banner and About screen, SHA-256 verification, one-tap install. Auto-download on Wi-Fi; tapping Update starts immediately on mobile data too. A per-version "What's new" sheet appears after upgrading.

## F-Droid

Gereh is prepared for inclusion in the [F-Droid](https://f-droid.org) open-source store (submission in progress; listing not guaranteed until their review passes). Store metadata lives in `fastlane/metadata/android/` (English and Persian) and the draft build recipe in `docs/fdroid/`. The F-Droid build is compiled from source by F-Droid with `GEREH_FDROID=1`: it contains no in-app updater, no install/notification permissions and no INTERNET permission — updates come from F-Droid itself. The GitHub build keeps the full automatic updater described above.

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

Difficulty calibration lives in `tools/difficulty-metrics.mjs`. Daily puzzles use the separate runtime generator in `src/core/generator.js`.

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

The native Android project is generated in CI, not committed. `scripts/patch-android-updater.mjs` patches the generated project with the update manager (parallel downloader, notifications, WorkManager checks), manifest entries and dependencies.

## Official Android release

A signed release APK is built only when a `v*` Git tag is pushed. Release signing uses the existing PKCS12 keystore and the repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`. Never commit the keystore or passwords. Keep a secure offline backup: future Android updates must use the same signing identity.

The workflow verifies the APK signature and publishes a SHA-256 checksum with the GitHub Release. Android requires the user to allow installs from this app once and confirm the installation; silent installation is not permitted for ordinary apps.

```bash
git tag vX.Y.Z
git push origin vX.Y.Z
```

## Project structure

```text
src/core/          Puzzle rules, solver, generator, calendar, achievements, update policy
src/render/        Canvas renderer and themes
src/data/          Canonical level JSON, mirror/bridge packs, generated catalogue
src/screens/       Menu, mirror and navigation screens
src/app.js         Screens, game loop, menus and interactions
src/store.js       Local progress, settings and validated backup/restore
src/native.js      Capacitor lifecycle, splash, status bar and haptics
assets/            Source app icon
public/            PWA manifest, versioned offline shell and generated icons
scripts/           Android/PWA icon generation, updater patch, release signing
tools/             Level catalogue generator and difficulty calibration
tests/             Unit tests (240) and Playwright mobile regressions
.github/workflows/ CI and tag-only Android release automation
```

## License

MIT. Vazirmatn is bundled at build time from the @fontsource/vazirmatn package under the SIL Open Font License.

# gereh — گره

**A Persian geometric puzzle, shaped by traditional tilework.**

Gereh is an offline-first, bilingual puzzle game built with HTML Canvas and packaged as a native Android app with Capacitor. The original game engine remains dependency-light; the Android shell adds native lifecycle handling, a launch splash screen, status-bar integration and optional haptic feedback.

## Game

- 60 handcrafted-by-generator levels across five chapters.
- Daily seeded puzzle archive with the last seven days, per-day records, and streak tracking.
- Interactive first-play tutorial with a guided 4×4 practice board.
- Free-play workbench and local Gereh Studio with custom puzzle creation.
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


## Gereh v1.1.0 — in development

The next release is being built as a fully offline upgrade. The development branch adds a wider offline play-and-create experience:

- Generate a solvable custom board by choosing its size, colour count and obstacle pattern.
- Tap cells to edit the obstacle layout; the board keeps its outer frame open and checks the checkerboard-parity condition required for a Hamiltonian path.
- Undo and redo obstacle edits.
- Play the generated puzzle, save it locally, or import/export it with a compact `G1-` share code.
- Use Android's native share sheet when available; copy the code as a fallback.
- Draw radial motifs in Motif Lab with rotational/reflection symmetry, edit points, undo/redo, and save/import/export `M1-` codes.
- Convert a motif into a playable board; bounded deterministic candidate ranking prefers better-balanced layouts while the generator independently validates solvability.
- Browse and replay the latest seven daily challenges offline, with a separate result record for each date.
- Learn the basic mechanics in a two-colour guided tutorial with a dedicated practice puzzle.
- Preserve saved Studio puzzles and motifs in local backups, including when restoring legacy backups.

All of this runs on-device. No account, server, cloud sync, analytics, or network connection is required. A quality score is a heuristic ranking signal, not a guarantee of difficulty or fun. This work is not part of the published `v1.0.1` release until the next version is reviewed and released.

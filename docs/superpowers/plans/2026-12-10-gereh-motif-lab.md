# Gereh Motif Lab — Implementation Plan

Date: 2026-12-10
Spec: `docs/superpowers/specs/2026-12-10-gereh-motif-lab-design.md`
Base: `feat/v1.1.0-foundation` at `4cc222177bdef3eb629fdefdd373b7fd9c5ad0f1`

## Global constraints
- Never modify `main`, the v1.0.1 tag/release, or the user's signing secrets.
- Keep this feature on `feat/v1.1.0-motif-lab`.
- No runtime dependencies, network services, accounts, or cloud persistence.
- Tests must be added before production behavior and observed failing in CI before implementation.
- Do not merge or publish an APK as part of this plan.

## Task 1 — Pure symmetry geometry
Files: `src/core/motif.js`, `tests/motif.test.js`.
- Add tests for 5/8/10 rotations, reflection, normalized point validation, degenerate/duplicate points, and bounded output.
- Export a small pure API: `validateMotif`, `expandMotif`, and `encodeMotifCode` / `decodeMotifCode`.
- Use normalized seed-wedge points, deterministic rotation matrices, optional reflection, a strict code prefix/version, and a hard input-size cap.
- Verify focused tests and full `npm test`.

## Task 2 — Local motif persistence
Files: `src/store.js`, `tests/store-motif.test.js`.
- Extend the existing store with `motif.saved`, capped at 30.
- Save/remove operations must follow the existing rollback-on-storage-failure pattern.
- Extend backup normalization/export/import without breaking older backups or losing saved Studio puzzles.
- Add tests first for save cap, replacement by ID, removal, failed persistence rollback, and legacy backup compatibility.
- Verify focused tests and full `npm test`.

## Task 3 — Motif Lab screen
Files: `index.html`, `src/app.js`, `src/i18n.js`, `styles/main.css`.
- Add a dedicated Motif Lab screen reachable from Gereh Studio.
- Add symmetry selector (5/8/10), reflection toggle, palette selector, line-width control, SVG preview, seed-wedge touch editor, undo/redo, clear, save, load, and code import/export.
- Use SVG DOM nodes and textContent/attributes rather than interpolating untrusted imported strings into HTML.
- Preserve Persian/English, RTL/LTR, keyboard focus, touch targets, and existing Studio navigation.
- Add UI contract tests or static checks only where the existing test setup supports them; keep the geometry and store behavior covered by unit tests.

## Task 4 — Documentation and verification
Files: `README.md`, `package.json`, `package-lock.json` only if version metadata is deliberately advanced.
- Document Motif Lab, code format limitations, offline storage, and the fact that motif-to-playable-puzzle conversion is future work.
- Run full test suite, production build, offline-shell check, and Android Capacitor sync via CI.
- Review the full branch for accessibility, import validation, storage rollback, and regression risk.
- Keep PR draft until all checks pass; do not merge or create a release APK.

## Interfaces
- Task 1 produces validated motif data and deterministic expanded geometry consumed by Task 3.
- Task 2 produces local store APIs consumed by Task 3.
- Task 3 consumes both interfaces; it must not duplicate geometry or persistence logic.
- Task 4 validates all previous tasks and documents the shipped scope.

## Completion contract
A task is complete only after its tests have run successfully in CI and the relevant output has been inspected. The full plan is complete only when all tests and production/offline/Android checks pass and a separate final review has been performed.


## Execution record — 2026-12-10

- Task 1 — Pure symmetry geometry: complete. Rotation matrix, reflection, schema validation, bounded point input, and M1 code round-trip are implemented and covered by tests.
- Task 2 — Local motif persistence: complete. Up to 30 motifs persist locally, failed writes roll back, and backups preserve compatibility with older data.
- Task 3 — Motif Lab screen: complete for this slice. Touch/keyboard point insertion, point selection/reposition/removal, symmetry, reflection, palette, line weight, undo/redo, clear, save/load, and code import/export are wired into the app.
- Task 4 — Documentation and CI: complete for this slice. README and this plan updated; CI run #96 passed all 29 tests, production build, offline-shell verification, Android SDK setup, Capacitor add, and Capacitor sync.
- Review: self-review completed against the design and plan. A duplicate-point editing edge case, one-point visibility after deletion, explicit history snapshot decoding, and clipboard fallback messaging were corrected.
- Remaining before release: manual QA on a physical Android device; integrate this feature after the parent Studio foundation PR; update package version/lockfile at release preparation; build and sign the final APK with the existing keystore. Motif-to-playable-puzzle conversion remains future work.
- Pull request #2 remains draft and targets `feat/v1.1.0-foundation`; it has not been merged. No APK or release was published.


## Motif-to-puzzle conversion execution — 2026-12-10

- Added `src/core/motif-puzzle.js`: rasterizes expanded motif strokes onto the interior of a square grid, balances candidate obstacle cells across checkerboard parity, and tries progressively smaller obstacle sets.
- Every candidate is passed to the existing Studio generator. The conversion returns success only when the generator produces a validated level with a Hamiltonian solution and a portable `G1-` code.
- Added board-size and colour-count controls to Motif Lab, plus a one-tap conversion action. Successful conversion opens the normal Studio result flow so the player can play, save, copy, or share it.
- Documented that the radial-to-square-grid mapping is approximate and that invalid layouts are rejected rather than silently altered into an unrelated puzzle.
- CI run #103 passed: 32/32 tests, dependency audit, production build, offline-shell verification, Android SDK setup, Capacitor add, and Capacitor sync.
- Remaining: manual QA on Android hardware; inspect visual quality of projected obstacle patterns; final integration with PR #1; release preparation and signed APK build. No merge or release performed.


## Puzzle quality selection — 2026-12-10

- Added `src/core/puzzle-quality.js` with a deterministic 0–100 heuristic score based on strand-length balance, endpoint separation, path turns, approximate rotational balance, and obstacle spacing.
- Motif conversion now evaluates a bounded set of deterministic candidate seeds and keeps the highest-scoring valid puzzle rather than accepting the first valid candidate.
- The result reports a qualitative tier (excellent/good/playable), numeric score, and number of candidates attempted. The Studio result view displays the score in Persian and English.
- The score is a quality heuristic only; solvability remains independently established by the existing generator and structural validation.
- CI run #117 passed: 33/33 tests, dependency audit, production build, offline-shell verification, Android SDK setup, Capacitor add, and Capacitor sync.
- Remaining: manual QA on Android hardware; tune scoring against real play sessions; integrate with the foundation PR; release preparation and signed APK build. No merge or release performed.


## Seven-day daily challenge archive — 2026-12-10

- Added a dedicated offline Daily hub with today's challenge and the previous six calendar days.
- Each date regenerates the same seeded 6×6 challenge locally; no server or network is involved.
- Historical challenges can be replayed, and each completion/best time is stored against its own date key rather than incorrectly recording against today.
- The archive displays solved state and best time, plus the current daily streak.
- Extracted date handling and seeded puzzle creation into `src/core/daily.js`; local-date offsets use noon to avoid daylight-saving midnight edge cases, and invalid calendar keys are rejected.
- Added tests for local date formatting, month/year/leap-day offsets, invalid dates, deterministic challenge generation, and structural validity.
- CI run #126 passed: 37/37 tests, dependency audit, production build, offline-shell verification, Android SDK setup, Capacitor add, and Capacitor sync.
- Remaining: manual QA on Android hardware, verify the daily archive UI and replay navigation in both languages, then complete foundation integration and release preparation. No merge or release performed.


## Interactive first-play tutorial — 2026-12-10

- Added a dedicated two-colour 4×4 practice board with a known full-coverage solution and no obstacles, so new players can focus on the core gesture.
- Added a guided in-game coach panel with two live stages: draw the turquoise strand, then draw the blue strand. Copy explains touch-and-drag, orthogonal adjacency, no crossing, and complete tile coverage.
- The lesson advances only when both matching endpoint dots are connected; a long but incomplete strand does not advance it. Undo/redo/reset keep the coach stage in sync.
- Added a menu entry that remains available for replay; after completing or exiting once, its label changes to “Replay”.
- Added Persian/English tutorial copy, compact responsive styling, accessible live status text, and navigation back to the menu.
- Tutorial completion is stored in local settings only; no server or analytics.
- Added tests for tutorial-board structural validity, the complete two-strand solution, stage progression, endpoint validation, and undo progression.
- Final-head CI run #138 passed: 41/41 tests, production dependency audit, Vite production build, offline-shell verification, Android SDK setup, Capacitor add, and Capacitor sync.
- Remaining: final CI verification for the final README/docs commits, manual QA on Android hardware, and integration/release preparation. No merge or release performed.

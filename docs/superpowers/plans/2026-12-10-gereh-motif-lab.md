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

# Gereh Motif Lab — Design

Date: 2026-12-10
Status: Approved to proceed by the user's instruction to continue the selected Motif Lab direction.
Parent work: Gereh v1.1.0 Studio foundation.

## Intent
Add an offline geometric motif editor inside Gereh Studio. It should let players create a radial ornament from a small editable seed drawing and see the full ornament generated through symmetry. This gives Gereh a distinct creative identity rooted in geometric pattern-making rather than adding a decorative gallery alone.

## Goals
- Support rotational symmetry orders 5, 8, and 10.
- Optional reflection symmetry across the seed wedge.
- Touch-first point placement and editing in a bounded seed wedge, with a live full-pattern preview.
- Controls for a small curated palette and line weight.
- Undo, redo, clear, and local save/load.
- Export/import a compact, validated motif code that works offline.
- Keep the existing Studio puzzle generator and saved puzzles intact.
- Persian/English labels, RTL/LTR, accessible controls, and responsive Android layout.

## Non-goals for this slice
- Freehand brush strokes, arbitrary Bezier editing, layers, texture fills, or animation.
- Online gallery, cloud sync, accounts, social feeds, or paid services.
- Replacing the existing puzzle engine.
- Claiming every arbitrary motif can already be converted into a valid playable level. A later adapter can map selected motifs to puzzle layouts after its own solvability rules are designed.

## Constraints
- Use the existing vanilla JavaScript + Vite + Capacitor architecture.
- No new runtime dependency, network call, server, login, analytics, or Cloudflare.
- Work only on a development branch; preserve published v1.0.1 and the existing v1.1.0 foundation PR.
- Validate imported motif data as untrusted input and cap point/code counts.
- Persist only on-device and preserve compatibility with existing backups.

## Approaches considered
1. Canvas/freehand drawing: expressive, but difficult to make symmetry editing precise and testable on a small phone.
2. Seed-wedge vector editor with mathematical symmetry: precise, lightweight, deterministic, and easy to validate; selected.
3. Full node/curve CAD editor: too large for this release slice and adds complexity without improving the first usable workflow.

## Design decisions
- Represent the editable seed as a bounded list of normalized points in a single angular wedge.
- Generate rotated copies with standard 2D rotation matrices; optionally mirror the seed across the wedge bisector before rotation.
- Keep the seed geometry separate from the rendered full motif so symmetry changes are reversible.
- Store motif data as versioned JSON encoded in a short base64url code with strict schema and size limits.
- Render using SVG paths/lines in the app UI; no external image assets or network calls.
- Persist up to 30 saved motifs in the existing local store and include them in backup export/import without dropping existing Studio puzzles.
- Keep a clear distinction between a saved motif and a playable puzzle; puzzle conversion is deferred.

## Success criteria
- Symmetry transforms are deterministic and numerically bounded.
- 5-, 8-, and 10-fold rotation produce the expected copy counts; reflection doubles copies without duplicating wedge boundaries.
- Invalid, oversized, malformed, or out-of-range imports are rejected.
- Undo/redo, save/load, and backup compatibility are tested.
- CI tests and production build pass; Android sync remains unchanged and offline.

# PicoCraft modding roadmap

This document separates implemented preview groundwork from future milestones.

## 4.19.0 — Mod ABI and initial hooks

Preview implementation in this branch:
- Preserve JavaScript Mod API v2.
- Publish Rust Mod ABI v1 manifest and binary contract.
- Add world-scoped JavaScript hooks for `world.ready`, `block.changed`, `block.placed` and `block.broken`.
- Keep callbacks exception-isolated and clear them when the world stops.
- Add QA checks for the event API and mod runtime.

Acceptance criteria before a stable release:
- Add regression tests for callback order, unsubscribe and callback failure isolation.
- Verify mod events do not change game behaviour when no mod subscribes.
- Confirm deterministic block ID assignment for an identical enabled mod set.

## 4.20.0 — Rust SDK, WebAssembly loader and manager

Experimental groundwork now in this branch:
- Rust starter crate and manifest.
- Dedicated worker for module validation and initialization.
- Allowlisted `picocraft` imports only.
- IndexedDB-backed install/enable/remove manager.
- Worker startup timeout, binary-size limit and explicit linear-memory limit.
- Rust template build in CI.

Remaining before 4.20.0 is stable:
- Test a compiled module in Brave and at least one mobile browser.
- Add dependency version ranges and upgrade/rollback UX.
- Add a mod integrity digest and explicit trust confirmation.
- Add downloadable diagnostics and compatibility reports.

## 4.21.0 — Entity and world-generation APIs

Planned capabilities:
- Entity type descriptors: dimensions, collision, model references, attributes and spawn rules.
- Entity lifecycle callbacks: spawn, despawn, damage, target change and scheduled AI tick.
- Deterministic world-generation context with seed, biome, height and a bounded block-placement API.
- Structure and biome registration, plus ordered generation stages.
- Per-mod CPU/time budget, distance-based tick throttling and deterministic multiplayer data.
- No unrestricted per-frame callbacks.

Acceptance criteria:
- Entity and structure registration must be deterministic.
- Worldgen must produce matching results for the same seed and mod set.
- Entity logic must not run for every distant entity every frame.
- QA must test collision, spawn rules, chunk-edge generation and entity cleanup.

## 4.22.0 — Advanced shader and rendering mod support

Planned capabilities:
- TSL node-material extension points for custom block/entity materials.
- TSL-based post-processing effects with ordered passes.
- Optional WGSL-only advanced effects for WebGPU.
- Shader compilation diagnostics, cache keys and hot reload in development mode.
- Per-effect quality settings and frame-time budgets.
- Automatic fallback to the built-in renderer path.

Shader mods remain client-only. They cannot control multiplayer state or modify server-approved gameplay.

## QA dummy

The white QA dummy remains a development-only test actor. It should test the new event API, mod registration, mod failure isolation and (later) entity/worldgen/shader behaviours. It must not be included in normal game builds when the QA archive mode is enabled.

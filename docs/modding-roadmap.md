# PicoCraft modding roadmap

This document separates implemented preview groundwork from future milestones.

## 4.19.0 — Mod ABI and initial hooks

Implemented:
- Preserve JavaScript Mod API v2.
- Publish Rust Mod ABI v1 manifest and binary contract.
- Add world-scoped hooks for `world.ready`, `block.changed`, `block.placed` and `block.broken`.
- Keep callbacks exception-isolated and clear them when the world stops.

## 4.20.0 — Rust SDK, WebAssembly loader and manager

Implemented experimental foundation:
- Allocation-free `no_std` Rust SDK.
- Rust starter crate and manifest.
- Dedicated worker for module validation and initialization.
- ABI-version-aware `picocraft` import allowlist.
- IndexedDB-backed install/enable/remove manager.
- Worker startup timeout, 4 MiB binary limit and explicit 16 MiB linear-memory maximum.
- Real compiled-Wasm integration test in CI.

Remaining before 4.20.0 is stable:
- Test installing and launching a compiled module in Brave and at least one mobile browser.
- Add dependency version ranges and upgrade/rollback UX.
- Add mod integrity digests, explicit trust confirmation and downloadable diagnostics.

## 4.21.0 — Entity and world-generation APIs

Experimental implementation in this branch:
- ABI v2 adds bounded custom entity and structure JSON registration while preserving ABI v1 modules.
- Entities support orb, quadruped and humanoid models, bounded dimensions/health/speed and biome/height-aware spawn rules.
- Engine-owned behaviours: wander, follow player, avoid player, guard and stationary.
- Deterministic surface structure anchors derive from the world seed, mod ID and structure ID.
- Structures can cross chunk boundaries; each chunk deterministically places only its own part.
- World-scoped `entity.spawned`, `entity.damaged` and `entity.despawned` events.
- QA diagnostics expose registered entity/structure counts and live mod-entity count.
- Spawn and live-entity caps prevent mods from creating unlimited entities.
- Rust starter registers a Glow Wisp and a Mossy Shrine.

Known limits before a stable 4.21.0 release:
- Rust modules register declarative descriptors; they do not run arbitrary per-tick Rust callbacks.
- Structure templates are surface anchored; underground structure stages and custom biome registration are not exposed yet.
- Multiplayer approval/synchronization for gameplay mods is not implemented; Rust gameplay mods remain local single-player.

Acceptance criteria:
- Same seed and mod set must produce the same entity spawn positions and structure placements.
- Chunk-edge structure pieces must match independent of chunk load order.
- Entity collision, spawn limits, despawn and event cleanup must pass interactive QA.
- ABI v1 modules must still install and load without requesting v2 capabilities.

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

The white QA dummy remains a development-only test actor. Its suite now checks ABI v2 runtime availability, world entity/structure summaries and the entity lifecycle event surface. Visual entity-spawn and chunk-edge structure scenarios still need interactive browser QA.

# BoxCraft modding roadmap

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

## 4.22.0 — Advanced shader and rendering mods

Implemented preview on `feature/4.22-shader-rendering-mods`:
- Client-only `PicoCraftShaderMods` runtime with bounded registration and rollback on partial failure.
- Three.js r187 `MeshStandardNodeMaterial` creation on the native TSL/NodeMaterial path.
- Materials attach only to meshes inside the active PicoCraft scene; removal restores prior materials.

Example from a trusted client-side JS mod:
```js
const installed = picoGame.shaderMods.register({
  id: 'crystal-visuals',
  name: 'Crystal Visuals',
  materials: [{
    id: 'azure',
    color: 0x55cfff,
    emissive: 0x124b70,
    emissiveIntensity: 0.8,
    roughness: 0.28,
    metalness: 0.12
  }],
  effects: [{
    id: 'water-glint',
    effect: 'waterShimmer',
    enabled: true,
    order: 20
  }]
});

const THREE = await import('./three/three.webgpu.js');
const scene = picoGame.shaderMods.getScene();
const crystal = new THREE.Mesh(
  new THREE.IcosahedronGeometry(0.45, 1),
  new THREE.MeshStandardNodeMaterial()
);
scene.add(crystal);
picoGame.shaderMods.attachMaterial(crystal, 'crystal-visuals.azure');

// On mod unload:
scene.remove(crystal);
picoGame.shaderMods.remove('crystal-visuals');
```

- Ordered effect profiles map onto the renderer's bounded native effect controls.
- WGSL validation uses the active WebGPU device's `createShaderModule()` and compilation diagnostics, with a 32 KiB source cap. WGSL is compile-only and cannot submit GPU work.
- Material/effect limits per mod, renderer cleanup, and QA dummy registration/removal checks.
- Visual shader mods are client-only and separate from Rust/WASM gameplay modules.

Not yet implemented:
- A full-screen `PostProcessing` pass graph (bloom, depth-of-field and motion blur) is deferred; current profiles control existing native material effects.
- Validated WGSL is not linked into render pipelines. A capability-limited pipeline ABI and GPU-time budget are prerequisites.
- Brave and mobile visual QA is still required.

## QA dummy

The white QA dummy remains a development-only test actor. Its suite now checks ABI v2 runtime availability, world entity/structure summaries and the entity lifecycle event surface. Visual entity-spawn and chunk-edge structure scenarios still need interactive browser QA.

## 5.0.0 — World generation and ABI v3

Implemented preview on `release/boxcraft-5.0.0-world-reforged`:
- ABI v3 adds bounded `biomes.register` and `worldgen.terrain_profiles` descriptors.
- Custom biome descriptors define climate ranges, elevation band, surface/filler blocks
  and an engine-owned terrain profile.
- Terrain modifiers apply seeded profiles inside bounded climate and elevation ranges.
- Worker registration remains allowlisted, size-limited and isolated from the render loop.
- The Rust SDK and starter crate register a Crystal Highlands biome and ridge profile.
- ABI v1/v2 modules remain accepted by the worker and engine registry.
- Biome terrain quality now directly affects hills, dunes, mesas, mountain ridges,
  tropical relief and wetland flattening. Redwood and volcanic biomes receive distinct
  vegetation and rock features.

Before stable release:
- Run full Python/JavaScript/Rust CI.
- Browser-test several seeds and inspect coastline/river/chunk-boundary joins.
- Run desktop and mobile WebGPU visual QA.
- Confirm modded biome placement and Rust installation through the live manager.


# PicoCraft Mods

PicoCraft keeps its JavaScript Mod API v2 for backwards compatibility. The 4.19.0 preview added the first cross-language event hooks and Rust Mod ABI v1. The 4.20.0 preview added the Rust SDK, WebAssembly loader and mod manager. The 4.21.0 preview adds ABI v2 entity and deterministic structure registration.

## Existing JavaScript API v2

Place JavaScript modules in `mods/`. Mods are loaded from the start-menu Content Loadout before a world is created. The selected mod IDs are passed to that world; disabled mods may remain registered in memory but are excluded from that world's creative catalogue, recipes, and world generation.

Included examples:

- **Wild Garden** — meadow clover, bluebells, buttercups and wild flowers.
- **Forest Life** — glowcap mushrooms, pinecone clusters, moss sprouts and cave ferns.
- **Stoneworks** — basalt and slate building blocks with crafting recipes.

Existing mods with a default export and `apiVersion: 1` or `2` continue to work.

## Initial event hooks

A JavaScript mod can subscribe from its existing `onWorldReady(engine)` callback:

```js
export default {
  id: "example.events",
  name: "Example Events",
  version: "1.0.0",
  apiVersion: 2,
  onWorldReady(engine) {
    const stopListening = engine.events.on("block.placed", event => {
      console.log("Placed block", event.block, "at", event.x, event.y, event.z);
    });
  }
};
```

Implemented events in this preview are `world.ready`, `block.changed`, `block.placed` and `block.broken`. Listeners are scoped to a world and are removed when that world stops. Entity lifecycle events are also available: `entity.spawned`, `entity.damaged` and `entity.despawned`.

## Rust / WebAssembly ABI v1 and v2

See [the ABI specification](abi/README.md), [the allocation-free Rust SDK](rust-sdk/README.md) and [the Rust starter crate](rust-template/README.md). A Rust mod is compiled for `wasm32-unknown-unknown`, accompanied by a JSON manifest, then installed from the home-screen Rust/Wasm mod manager.

ABI v1 remains supported. ABI v2 adds:
- Custom entity type descriptors with bounded dimensions, health, speed, spawn rules and model colour.
- Five engine-owned behaviours: wander, follow player, avoid player, guard and stationary.
- Deterministic surface structure templates with at most 64 block offsets.
- Entity lifecycle events for JavaScript observers.

Rust mods register descriptors during initialization; the engine owns collision, navigation, scheduling, rendering and world generation. Arbitrary Rust code is not executed every frame.

The loader rejects imports outside the PicoCraft host-function allowlist. It does not expose DOM, filesystem, networking, or WASI imports. WASM code runs in a dedicated worker with a startup timeout and a declared linear-memory limit. These limits reduce exposure but are not a guarantee that every possible malicious binary is harmless.

The browser stores installed mod binaries in IndexedDB. Mods are local single-player content only in this preview; multiplayer compatibility and server-side approval are not implemented.

## Rendering and future APIs

The 4.21.0 preview now expands entity behaviours and deterministic structure world-generation APIs. The planned 4.22.0 rendering API will use Three.js TSL for portable custom materials and post-processing, with WGSL reserved for WebGPU-specific advanced effects. The current loader does not execute shader source. See [the modding roadmap](../docs/modding-roadmap.md).

Only install mods from sources you trust. A mod can still damage a world through the game APIs it is granted, even when its execution is isolated.

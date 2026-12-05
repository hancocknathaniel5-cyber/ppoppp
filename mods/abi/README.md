# PicoCraft Rust Mod ABI v1 and v2

Status: experimental development preview. ABI v1 remains supported; ABI v2 adds the 4.21.0 entity and world-generation registration surface.

Rust mods are compiled to WebAssembly using `wasm32-unknown-unknown`. Each install consists of a JSON manifest and a `.wasm` binary. The browser manager stores both in IndexedDB and validates the module in a dedicated Worker before passing its descriptors to the existing PicoCraft Mod API v2 registry.

## Binary contract

The module must:
- Export a linear memory named `memory`.
- Export `pc_mod_init(host_abi: i32) -> i32`.
- Return `0` from `pc_mod_init` when initialization succeeds.
- Import host functions only from the `picocraft` namespace.
- Avoid WASI, filesystem, networking, browser DOM and other host imports.

The host reports the ABI version selected by the manifest through `pico_api_version()`. ABI v1 modules continue to receive version 1 and use the original five imports. ABI v2 modules receive version 2 and may use the v1 functions plus the two new imports below.

## Host functions

| Import | WebAssembly signature | Capability | ABI |
|---|---|---|---|
| `pico_api_version` | `() -> i32` | Always available | v1, v2 |
| `pico_log` | `(ptr, len) -> void` | `logging` | v1, v2 |
| `pico_register_block` | `(name_ptr, name_len, r, g, b, solid, model) -> i32` | `content.blocks` | v1, v2 |
| `pico_register_recipe_json` | `(ptr, len) -> i32` | `content.recipes` | v1, v2 |
| `pico_register_world_feature_json` | `(ptr, len) -> i32` | `worldgen.features` | v1, v2 |
| `pico_register_entity_json` | `(ptr, len) -> i32` | `entities.register` | v2 |
| `pico_register_structure_json` | `(ptr, len) -> i32` | `worldgen.structures` | v2 |

Pointers and lengths refer to the module's exported linear memory. Strings are UTF-8. JSON descriptors are limited to 4 KiB each. Registration functions return a one-based registration index or a negative value on failure.

## ABI v2 entity descriptor

Example:

```json
{
  "id": "glow_wisp",
  "name": "Glow Wisp",
  "model": "orb",
  "behaviour": "wander",
  "color": [0.35, 0.82, 1.0],
  "scale": 0.9,
  "radius": 0.18,
  "height": 0.5,
  "health": 6,
  "speed": 0.42,
  "spawn": {
    "biomes": ["plains", "forest"],
    "chance": 0.06,
    "minY": -90,
    "maxY": 55,
    "groupMin": 1,
    "groupMax": 2
  }
}
```

Entity IDs are namespaced with the mod ID. Supported models are `orb`, `quadruped` and `humanoid`. Supported engine-owned behaviours are `wander`, `follow_player`, `avoid_player`, `guard` and `stationary`. The engine owns collision, path checks, movement scheduling, health handling and despawning. A mod may register at most 12 entity types. Total live local entities remain bounded by the engine's 20-entity cap.

These are declarative behaviours, not arbitrary Rust callbacks. ABI v2 does not run mod code every rendered frame.

## ABI v2 structure descriptor

Example:

```json
{
  "id": "mossy_shrine",
  "gridSize": 64,
  "chance": 0.07,
  "biomes": ["plains", "forest"],
  "blocks": [
    { "x": 0, "y": 0, "z": 0, "block": "Cobblestone" },
    { "x": 1, "y": 0, "z": 0, "block": "Cobblestone" },
    { "x": 0, "y": 1, "z": 0, "block": "Rust Crystal" }
  ]
}
```

A structure uses at most 64 block offsets. Each offset is limited to ±8 blocks on each axis. `gridSize` is bounded to 32–128 blocks and `chance` to 0–0.25 per region cell. The vertical anchor is the terrain surface; block Y offsets are relative to the first block above that surface. Blocks can refer to built-in names or blocks registered by the same mod. Region anchors derive from the world seed and structure ID. Every chunk independently places only the part inside its own bounds, so chunk generation order does not change the result.

## v1 world features

ABI v1's plant-feature descriptors remain supported. They register deterministic surface or cave plants filtered by biome and height. ABI v2 retains this function unchanged and adds structure templates.

## Resource limits and isolation

- Binary size: at most 4 MiB.
- Worker initialization timeout: 5 seconds; an over-time worker is terminated.
- Linear memory must declare an explicit 16 MiB maximum. Shared memory and memory64 are rejected.
- Maximum 56 registered blocks, 64 recipes, 128 plant features, 12 entity types and 12 structures per mod.
- Structures are limited to 64 blocks each; the active world entity count stays under the engine's 20-entity limit.
- Imports are allowlisted; imported memories, tables, globals, WASI and unknown functions are rejected.
- Worker has no game DOM, page storage handle or direct network API.
- Installed binaries and manifests are stored in IndexedDB.

These checks reduce the privileges exposed to a mod, but they are not a universal proof of safety. Only install code from sources you trust. A mod can still damage a world through the game APIs it is granted.

## Build the Rust starter

```sh
rustup target add wasm32-unknown-unknown
cargo build --manifest-path mods/rust-template/Cargo.toml --target wasm32-unknown-unknown --release
```

Use `mods/rust-template/picocraft.mod.json` and the generated `.wasm` file in the home-screen mod manager.

## Future extensions

The 4.22.0 rendering milestone is separate from the gameplay ABI. It will prefer Three.js TSL node graphs for portable custom materials and post-processing, with WGSL reserved for WebGPU-specific advanced effects. The current loader does not execute shader source.

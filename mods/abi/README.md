# PicoCraft Rust Mod ABI v1

Status: experimental development preview.

Rust mods are compiled to WebAssembly using the `wasm32-unknown-unknown` target. Each install consists of a JSON manifest and a `.wasm` binary. The browser-side manager stores both in IndexedDB and validates the module in a dedicated Worker before passing its content descriptors to the existing PicoCraft Mod API v2 registry.

## Binary contract

The module must:
- Export a linear memory named `memory`.
- Export `pc_mod_init(host_abi: i32) -> i32`.
- Return `0` from `pc_mod_init` when initialization succeeds.
- Accept ABI version `1`.
- Import host functions only from the `picocraft` module namespace.
- Avoid WASI, filesystem, networking, browser DOM and other host imports.

The runtime currently accepts these function imports:

| Import | WebAssembly signature | Capability |
|---|---|---|
| `pico_api_version` | `() -> i32` | Always available |
| `pico_log` | `(ptr: i32, len: i32) -> void` | `logging` |
| `pico_register_block` | `(name_ptr, name_len, r, g, b, solid, model) -> i32` | `content.blocks` |
| `pico_register_recipe_json` | `(ptr, len) -> i32` | `content.recipes` |
| `pico_register_world_feature_json` | `(ptr, len) -> i32` | `worldgen.features` |

Pointers and lengths refer to the module's exported linear memory. Strings are UTF-8. JSON descriptors are limited to 4 KiB each. The block registration function accepts RGB floats from 0 to 1, a solid flag, and model 0 (cube) or 1 (crossed plant). The return value is the one-based registration index, or a negative value on failure.

The `picocraft-mod-sdk` crate wraps these functions with allocation-free Rust helpers. The recipe and world-feature JSON objects use the same shapes as the existing JavaScript Mod API v2. Block and recipe IDs are assigned by the engine's deterministic registration order; mods should refer to their own blocks by name in descriptors.

## Resource limits and isolation

- Binary size: at most 4 MiB.
- Worker initialization timeout: 5 seconds; an over-time worker is terminated.
- ABI v1 memory must declare an explicit 16 MiB maximum. Shared memory and memory64 are rejected.
- Maximum 56 registered blocks, 64 recipes and 128 world features per mod.
- Imports are allowlisted; imported memories, tables, globals, WASI and unknown functions are rejected.
- Worker has no game DOM, page storage handle or direct network API.
- Installed binaries and manifests are stored in IndexedDB.

These checks reduce the privileges exposed to a mod, but they are not a universal proof of safety. Only install code from sources you trust. A mod can still damage a world through the game APIs it is granted.

## Build the Rust starter

Install Rust and add the target:

```sh
rustup target add wasm32-unknown-unknown
cargo build --manifest-path mods/rust-template/Cargo.toml --target wasm32-unknown-unknown --release
```

The binary is written to:

```text
mods/rust-template/target/wasm32-unknown-unknown/release/picocraft_rust_starter.wasm
```

Use `mods/rust-template/picocraft.mod.json` as the manifest in the home-screen manager.

## ABI evolution

ABI v1 covers static blocks, recipes and surface/cave world features. 4.21.0 is planned to add bounded entity registration, entity lifecycle callbacks, deterministic world-generation contexts and per-tick budgets. Those capabilities are not part of ABI v1 and must not be emulated through unbounded polling.

The 4.22.0 rendering milestone is planned to expose a separate client-only shader API. It will prefer Three.js TSL node graphs for portable custom materials and post-processing, with WGSL reserved for WebGPU-specific advanced effects. The current loader does not execute shader source.

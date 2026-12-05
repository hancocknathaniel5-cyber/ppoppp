# PicoCraft Rust Mod Starter

This Rust crate uses the allocation-free `picocraft-mod-sdk` helper library. It registers a crystal block, a Glow Wisp entity and a deterministic Mossy Shrine structure through ABI v2.

## Build

Install Rust, then add the browser WebAssembly target:

```sh
rustup target add wasm32-unknown-unknown
cargo build --manifest-path mods/rust-template/Cargo.toml --target wasm32-unknown-unknown --release
```

The output binary is `target/wasm32-unknown-unknown/release/picocraft_rust_starter.wasm` relative to this crate directory.

## Install

In PicoCraft's home screen, open the Rust / WebAssembly Mods area. Select:
- `picocraft.mod.json` as the manifest.
- The generated `.wasm` file as the compiled module.

The sample manifest ID and the Rust source must be kept in sync when you fork the template.

## Rust SDK functions

The path dependency `../rust-sdk` exports block/recipe/feature helpers plus `register_entity_json` and `register_structure_json`. It also provides `BlockModel` and `ModError`. It uses `core` only and has no third-party dependencies.

## Included 4.21 examples

- **Glow Wisp:** a cyan orb using the built-in `wander` behaviour. Spawn rate, group size, health, scale and movement speed are bounded by the engine.
- **Mossy Shrine:** a seeded structure assembled from block offsets. Neighbouring chunks calculate the same anchor, so structures remain intact across chunk boundaries.

## Rules

- Use `wasm32-unknown-unknown`.
- Export `memory` and `pc_mod_init(host_abi)`.
- Return zero for successful initialization.
- Import only documented functions from `picocraft`.
- Do not use filesystem, networking, browser APIs or WASI.
- ABI v1 mods remain supported. ABI v2 adds declarative entity types and deterministic surface structures; it does not execute arbitrary Rust code every frame.
- Entity behaviours are engine-owned presets, not unbounded callbacks. Custom shader execution remains a separate future milestone.

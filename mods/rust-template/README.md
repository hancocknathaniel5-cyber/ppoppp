# BoxCraft Rust Mod Starter

This Rust crate uses the allocation-free `picocraft-mod-sdk` library. Its
ABI v3 example registers a crystal block, a Glow Wisp entity, a deterministic
Mossy Shrine structure, a custom **Crystal Highlands** biome and a seeded ridge
terrain modifier.

## Build

Install Rust, then add the browser WebAssembly target:

```sh
rustup target add wasm32-unknown-unknown
cargo build --manifest-path mods/rust-template/Cargo.toml --target wasm32-unknown-unknown --release
```

The output binary is
`target/wasm32-unknown-unknown/release/picocraft_rust_starter.wasm`
relative to this crate directory.

## Install

In BoxCraft's home screen, open the Rust / WebAssembly Mods area. Select
`picocraft.mod.json` as the manifest and the compiled `.wasm` file as the
module. Keep the sample manifest ID and Rust source in sync when forking.

## ABI v3 example

- **Glow Wisp:** a cyan orb using the built-in `wander` behaviour. Spawn rate,
  group size, health, scale and movement speed are bounded by the engine.
- **Mossy Shrine:** a seeded structure assembled from block offsets. Neighbouring
  chunks calculate the same anchor.
- **Crystal Highlands:** a climate/elevation biome using an engine-owned ridge
  profile and custom top/filler blocks.
- **Ridge modifier:** adds another deterministic relief layer in the matching
  climate band.

## Rules

- Use `wasm32-unknown-unknown`.
- Export `memory` and `pc_mod_init(host_abi)`.
- Return zero for successful initialization.
- Import only documented functions from `picocraft`.
- Do not use filesystem, networking, browser APIs or WASI.
- ABI v1 and v2 mods remain supported; ABI v3 adds the two bounded worldgen
  registrations without introducing arbitrary per-frame Rust callbacks.

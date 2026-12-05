# PicoCraft Rust Mod Starter

This Rust crate uses the allocation-free `picocraft-mod-sdk` helper library. It registers one cube block and writes one diagnostic log message.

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

The path dependency `../rust-sdk` exports `api_version`, `log`, `register_block`, `register_recipe_json` and `register_world_feature_json`, plus `BlockModel` and `ModError`. It uses `core` only and has no third-party dependencies.

## Rules

- Use `wasm32-unknown-unknown`.
- Export `memory` and `pc_mod_init(host_abi)`.
- Return zero for successful initialization.
- Import only documented functions from `picocraft`.
- Do not use filesystem, networking, browser APIs or WASI.
- ABI v1 is content registration only; entity callbacks and shader source are future milestones.

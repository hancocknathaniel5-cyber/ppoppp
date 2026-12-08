# BoxCraft Rust Mod SDK

A small, allocation-free `no_std` Rust SDK for BoxCraft's WebAssembly mod ABI.
The 0.2.x SDK targets ABI v3; existing v1 and v2 mods remain supported by the
host when they declare their original manifest ABI.

## Add it to a mod

```toml
[dependencies]
picocraft-mod-sdk = { path = "../rust-sdk" }
```

The crate name is retained for compatibility with existing Rust projects.

## Available API

- `api_version() -> u32`
- `log(&str)`
- `register_block(name, [r, g, b], solid, BlockModel)`
- `register_recipe_json(&str)`
- `register_world_feature_json(&str)`
- `register_entity_json(&str)`
- `register_structure_json(&str)`
- `register_biome_json(&str)`
- `register_terrain_modifier_json(&str)`

All helpers are allocation-free and use `core` only. There are no third-party
dependencies. Registration returns a `Result` when the host can reject a
descriptor.

## ABI v3 world generation

Custom biome descriptors select a temperature/moisture range, an elevation
range, surface and filler blocks, and one of the engine-owned terrain profiles:
`rolling`, `dunes`, `ridges`, `mesa` or `flat`.

Terrain modifiers apply the same bounded profiles to climate/elevation bands.
The engine—not the mod—owns terrain sampling, chunk scheduling and block writes.
The worker limits each mod to eight biome registrations and eight terrain
modifiers, with an aggregate per-world cap.

## Compatibility and sandbox

- ABI v1: static blocks, recipes and world features.
- ABI v2: declarative entities and bounded surface structures.
- ABI v3: bounded custom biomes and declarative terrain profiles.
- WebAssembly modules use the documented `picocraft` imports only.
- No WASI filesystem, networking, browser APIs or arbitrary frame callbacks.
- The worker retains its memory limit and validates descriptors before passing
  them to the engine.

Keep a mod's `abiVersion` and requested `capabilities` aligned with the API
it uses. The crate's package name remains `picocraft-mod-sdk` so existing path
dependencies and imports do not need to be renamed.

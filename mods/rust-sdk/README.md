# PicoCraft Rust Mod SDK

An allocation-free, `no_std` Rust wrapper around the stable host imports in PicoCraft Rust Mod ABI v1.

## Add it to a mod

```toml
[dependencies]
picocraft-mod-sdk = { path = "../rust-sdk" }
```

For published mods, use the SDK version/tag matching the PicoCraft ABI version rather than copying the development path dependency.

## Available API

- `api_version() -> u32`
- `log(&str)`
- `register_block(name, [r, g, b], solid, BlockModel)`
- `register_recipe_json(&str)`
- `register_world_feature_json(&str)`

All helpers are allocation-free and return `Result` where host registration can fail. The crate has no third-party dependencies and uses only `core`. ABI v2 entity types use engine-owned behaviours (`wander`, `follow_player`, `avoid_player`, `guard` or `stationary`); structure templates are bounded to 64 block offsets and deterministic region anchors.

## Important limitations

ABI v1 registers static content during `pc_mod_init`. It does not keep a Rust runtime ticking after initialization. Entity callbacks and more advanced world-generation contexts are planned for ABI v2 (4.21.0). Shader integration is separate and planned for 4.22.0.

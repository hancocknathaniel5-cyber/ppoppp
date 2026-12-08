# BoxCraft 5.0.0 — World Reforged

BoxCraft is a browser voxel sandbox powered by Three.js r187 WebGPU. The
5.0.0 release builds on the 4.27.0 terrain coordinator and focuses on coherent
world generation, biome identity, mobile UI and an extensible mod ABI.

## 5.0.0 highlights

- One terrain coordinator owns land, islands, ridges, rivers, lakes, wetlands
  and oceans. Water columns now use the coordinator's shared visible-surface Y.
- Freshwater streams, lakes and mangrove wetlands share one surface plane;
  oceans retain a separate sea plane. Water fill uses an exclusive upper bound,
  eliminating the previous one-block overfill.
- Wider ocean shelves and channel-bank falloffs soften coastlines and river edges.
- Biomes shape terrain: desert dunes, badlands mesa steps, alpine ridges,
  tropical hills and low wetland floodplains.
- Redwood Forest and Volcanic Highlands add distinct trees, ground material,
  rock spires, ferns and rare exposed lava features; Badlands add sandstone
  hoodoo pillars with hardened caps.
- Number and text seeds remain deterministic and can now be randomized or copied
  from single-player and multiplayer setup, and the active seed is displayed in-game.
- Mobile menus, touch HUD, hotbar and action controls use a more compact layout.
- Mod API v3 adds bounded custom-biome and declarative terrain-profile registration.
  ABI v1 and v2 mods remain supported.
- Rust SDK and starter template target ABI v3; WebAssembly remains isolated,
  import-allowlisted and memory-limited.

## Running

Serve the repository over trusted HTTPS or another supported secure browser
context. Open `index.html`; keep `engine.js`, `renderer-webgpu.js`,
`mod-runtime.js`, `mod-worker.js`, `app.js`, the `three/` bundle and assets
at their expected relative paths. WebGPU is required; there is no WebGL fallback.

## Mod ABI

Rust manifests use `format: "picocraft-wasm-mod"` and `abiVersion: 1`, `2`
or `3`. ABI v3 adds `biomes.register` and `worldgen.terrain_profiles`.
Custom biomes and modifiers are declarative, bounded descriptors; the engine
retains control over terrain scheduling and sampling.

## Compatibility

The public browser API remains `window.PicoCraft` for existing integrations.
Existing `picocraft-world-*` local saves and installed-mod storage keys are
retained. The visible product identity is BoxCraft.

## Validation

CI checks JavaScript syntax, builds the Rust WebAssembly template, validates
ABI imports, compiles the Python host and runs the Python regression suite.
Actual browser GPU rendering and device-specific mobile performance still
require testing on target browsers and hardware.

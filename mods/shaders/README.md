# PicoCraft custom rendering mods — 4.22.0 design

This folder documents the planned rendering extension API. Custom shader execution is not enabled by the current Rust/Wasm loader.

## Primary language: Three.js TSL

The current client uses Three.js r187 WebGPURenderer and NodeMaterials. Custom materials and post-processing should be exposed as reviewed TSL node-graph modules, not as legacy ShaderMaterial or onBeforeCompile hooks. TSL is the portable path because Three.js can translate node graphs for the supported renderer backend.

## Advanced language: WGSL

WGSL source may be supported for explicit WebGPU-only effects. A WGSL mod must declare that it is backend-specific. Its shader modules must be compiled and checked before activation, with diagnostics returned to the mod manager.

## Required boundaries

- Rendering mods are client-only and cannot change authoritative gameplay.
- A mod may replace only registered material/effect slots; it cannot replace the renderer or access the whole GPU device.
- Custom effects can be disabled independently from standard world rendering.
- Compilation errors disable the offending mod and preserve the built-in material.
- Define texture, uniform, pass-count, memory, and frame-time budgets before enabling third-party effects.
- A graphics-settings fallback must always be available.
- TSL is the default; raw WGSL is an advanced opt-in tier.

## Planned stages

4.22.0 should first add material overrides for custom blocks and entities, then post-processing nodes, then optional WGSL passes. Each stage needs visual regression cases in the QA test scene.

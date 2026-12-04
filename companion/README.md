# PicoCraft Companion 4.12

PicoCraft Companion packages the browser client locally so Single Player does not need the Pico server or an internet connection after installation.

## Build

From the repository root:

```powershell
py tools/build_companion.py
```

This creates `dist/PicoCraft-Companion` and includes the local mod examples under `mods/`.

## Install for local testing

1. Open `brave://extensions` in Brave.
2. Enable **Developer mode**.
3. Choose **Load unpacked**.
4. Select the `dist/PicoCraft-Companion` folder.
5. Click the PicoCraft extension icon to launch the game.

## Current architecture

- Single-player worlds and rendering run on the player's device.
- Three.js r187 WebGPU is the only graphics backend; WebGL fallback is disabled.
- `engine.js` owns voxel simulation, world generation, chunks and gameplay state.
- `renderer-webgpu.js` owns the Three.js scene, materials, lights, camera and GPU rendering.
- The Pico host is only needed for multiplayer synchronisation and online mini games.

## Mods

See `mods/README.md` for the versioned PicoCraft Mod API. Mods must be loaded before creating a world. The API currently supports custom coloured blocks and an `onWorldReady` callback. Multiplayer mod synchronisation is not implemented; players need compatible local mods.

The build deliberately excludes `three/three.module.js`, the legacy WebGL bundle. The active renderer imports `three.webgpu.js`, which uses the core and TSL modules.


## Resource packs

See `resource-packs/README.md` for the PicoCraft 16×16 texture pack format. Resource packs are selected from a folder in the in-game Settings screen.

## 4.12 world and water update

- Clouds are now smooth, three-dimensional cumulus forms in a higher, separate sky layer instead of voxel-shaped cloud banks.
- Water uses smoothed shared surface corners, full-height falling columns and a faster bounded flow simulation.
- Craft a bucket from three iron ingots. Use it on a source-water block to fill it, then use the water bucket to place a new source.
- Player block placement, completed mining and received multiplayer block edits rebuild the changed chunk immediately. Survival mining time still follows block hardness and tool tier.
- The procedural 16×16 block atlas now adds subtle deterministic material grain and surface variation.

# PicoCraft Companion 4.16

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

## 4.13 content and gameplay update

The home-screen Content Loadout applies its selections before a new single-player world starts.

### Included mods

- `wild-garden` — flowers, clover and meadow plants
- `forest-life` — woodland details, glowcaps and cave ferns
- `stoneworks` — basalt/slate blocks and recipes

The Mod API is now v2: it supports cube and crossed-plant blocks, recipes, and deterministic biome-aware surface/cave world features. Select mods in the home menu. The enabled mod list is stored with the local loadout and passed to each world.

### Included resource packs

- `lush` — richer woodland colours
- `sunlit` — warmer, brighter textures
- `deepstone` — cooler stone and forest textures

Choose a built-in pack from the home menu, or import a custom folder. Packs support 16×16 PNG, WebP and SVG tiles.

### Gameplay and HUD

- Food now has a timed eating action and animated 3D held-item movement.
- Main hand and offhand items render as separate 3D meshes. Click the offhand equipment slot or press G to swap.
- Crafting includes recipe search and one-click ingredient auto-fill.
- Additional biome variants and biome-aware vegetation have been added.


## 4.14 cave lighting and visual polish

- Caves and enclosed underground areas now suppress sky and moon lighting. Open vertical shafts remain bright, while sealed cave spaces need a placed or held torch to be comfortably visible.
- A torch held in the main hand or offhand now contributes a warm local light.
- The empty offhand arm is hidden; when an offhand item is equipped, its item model is positioned over the left palm.
- Main-hand and offhand item models are aligned with their matching hands rather than floating near the screen centre.
- Crossed plant models start at the block surface, and plant atlas stems extend to their bottom row to remove the floating appearance.
- Oak, spruce, birch, cherry and autumn leaves use distinct pixel-cluster textures with transparent gaps, highlights and darker leaf edges.


## 4.15 ores and lava update

- Ore textures now use connected mineral seams, brighter crystal edges and rock-specific detail. Deepslate ore variants only generate below the deepslate-layer cutoff.
- Ore faces use a separate transparent additive glow overlay. The glow mask is rebuilt when a resource pack refreshes the block atlas.
- Natural underground lava pools form on cave floors deep below the surface. Rare surface springs create small basins on dry terrain.
- Lava remains non-solid for movement, but its visible faces are culled like a full block. Nearby lava adds warm local illumination and a subtle flicker.


## 4.16 quality-of-life update

- Shift-click inventory or hotbar stacks to move items between the backpack and hotbar. Matching stacks are filled first.
- Right-click an inventory or hotbar stack to split half into an empty slot on the opposite side.
- Inventory sorting now tidies the backpack without rearranging the player's hotbar.
- Creative middle-click picks the targeted block, selecting an existing hotbar copy before adding a new stack.
- Press **H** to hide or restore the HUD while playing.

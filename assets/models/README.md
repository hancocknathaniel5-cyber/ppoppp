# Blockbench model integration

The editable source models were supplied in the Blockbench archive. The runtime keeps the relevant cube bounds and pivots in `blockbench-tools.json`, so the WebGPU client does not need Blockbench's editor runtime.

- `blockbench-tools.json`: extracted cube geometry for the sword, pickaxe, axe and shovel. The renderer applies wood/stone/iron materials and accepts gold/diamond material overrides.
- `player-rig.json`: six-part player layout and animation pivots based on `model-player.bbmodel`.
- `player-skin.svg`: custom 64×64 pixel-art atlas mapped to the Blockbench player's UV layout and applied to the player meshes.
- `tool-materials.json`: material ID mapping and wood/stone/iron/gold/diamond palettes.

The first-person held tools now use the Blockbench cube geometry. Local and multiplayer third-person avatars use a six-part rig with walking limb animation. These models are built with the existing Three.js r187 WebGPU renderer; no second renderer or runtime dependency is introduced.

The embedded textures in the supplied Blockbench files are mostly flat palette/UV swatches rather than finished item skins, so the runtime uses clean material palettes instead of presenting those swatches as finished textures. The original `.bbmodel` files remain editable in the original archive.

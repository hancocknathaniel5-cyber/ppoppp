# Blockbench model integration

This folder contains the model metadata and the custom 64×64 player skin for the Blockbench model set supplied for PicoCraft.

- `player-rig.json` records the six-part player layout and animation pivots derived from `model-player.bbmodel`.
- `player-skin.svg` is the included pixel-art skin atlas source.
- `tool-materials.json` maps the existing wooden, stone and iron tool IDs to material palettes and defines gold/diamond palettes for future item IDs.

The game renderer currently builds these parts as low-overhead cuboids in its existing geometry layers. That keeps the player and held tools compatible with the current WebGPU renderer without introducing a second renderer or loading Blockbench's editor runtime. The original .bbmodel files remain the editable source assets in the uploaded model archive.

# PicoCraft Resource Packs

## Bundled texture packs

The Home screen includes three ready-to-enable packs: **Lush Worlds** (`lush`), **Sunlit Realms** (`sunlit`) and **Deepstone Contrast** (`deepstone`). Each includes original 16×16 SVG pixel-art textures for the common terrain and building blocks. They load before the world is played.

Resource packs replace atlas tiles. Select one from **Home → Content Loadout** before creating a world, or use the custom folder picker.

## Built-in packs

- `lush` — richer woodland greens and warmer earth textures
- `sunlit` — brighter grass, sand and timber colours
- `deepstone` — cooler, darker stone and forest palette

Each pack includes original 16×16 SVG pixel-art tiles for grass, dirt, stone, log, leaves, sand, planks and cobblestone. The game rasterizes these as atlas tiles before the world is generated.

## Custom pack format

A folder needs a `manifest.json` and texture files:

```
MyPack/
  manifest.json
  textures/
    grass.svg
    dirt.svg
    stone.svg
```

Example manifest:

```json
{
  "format": "picocraft-resource-pack",
  "version": 1,
  "name": "My Pack",
  "textures": {
    "1": "textures/grass.svg",
    "2": "textures/dirt.svg",
    "3": "textures/stone.svg"
  }
}
```

Supported textures are PNG, WebP and SVG. Block texture IDs use the PicoCraft block catalogue. Textures are normalized to 16×16 and padded for atlas mipmaps. Resource packs replace block textures only; they do not execute scripts or change block behaviour. A pack is selected for each new world from the start menu.

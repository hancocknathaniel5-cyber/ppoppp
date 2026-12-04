# PicoCraft Resource Packs — format v1

PicoCraft block textures are **16×16 pixels**. A resource pack is a folder containing a manifest and PNG or WebP textures.

## Folder layout

```text
MyResourcePack/
  manifest.json
  textures/
    grass.png
    dirt.png
    stone.png
```

## manifest.json

```json
{
  "format": "picocraft-resource-pack",
  "version": 1,
  "name": "My First Pack",
  "textures": {
    "1": "textures/grass.png",
    "2": "textures/dirt.png",
    "3": "textures/stone.png"
  }
}
```

The keys are PicoCraft block texture IDs. The values are paths relative to the pack folder. Add more entries to replace more block textures; omitted IDs keep their built-in textures.

## Install

1. Start a world in PicoCraft.
2. Open Settings while in the world.
3. Find **Resource pack** and select the pack folder.
4. PicoCraft reads manifest.json and applies the matching textures immediately.

The loader accepts PNG and WebP files, scales them to 16×16 with pixel-art sampling, and builds padded atlas tiles to prevent neighbouring textures bleeding into each other. Keep each texture small; files larger than 2 MB are ignored.

## Notes

- This is PicoCraft's own simple resource-pack format, not a direct Minecraft Java/Bedrock ZIP pack importer.
- The current pack format replaces block atlas textures only. It does not yet replace sounds, UI, entity skins, models or shaders.
- Resource packs are applied to the current running world. Select the pack again after starting another game session.
- For multiplayer, every player must install the same pack locally. The server does not distribute pack files.

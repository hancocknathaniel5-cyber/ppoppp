# PicoCraft modding (API v1)

PicoCraft mods are local JavaScript ES modules. Load them before creating a world so custom blocks are included in the world atlas and creative catalogue.

## Load a mod

Open the PicoCraft Companion browser developer console and run:

```js
await PicoCraft.loadMod('./mods/example-blocks.js');
console.table(PicoCraft.getMods());
```

Then start or re-enter a world. Mods are local code: only load modules you trust.

## Mod format

A module exports one default object:

```js
export default {
  id: "my-mod.blocks",
  name: "My Blocks",
  version: "1.0.0",
  apiVersion: 1,
  blocks: [
    { name: "Ruby Block", color: "#b52c52", solid: true },
    { name: "Glass Block", color: "#78dbe8", solid: true, transparent: true }
  ],
  onWorldReady(engine) {
    engine.showMessage("My mod is ready");
  }
};
```

- `id` must be unique and use lowercase letters, numbers, dots, underscores or hyphens.
- Custom block IDs are allocated automatically from 200 through 255.
- `color` accepts a six-digit hex colour or an RGB array.
- `solid` defaults to true. `transparent` defaults to false.
- `onWorldReady(engine)` is optional and receives the public game API after startup.
- `PicoCraft.getMods()` lists registered mods.

## Current limits

API v1 supports custom solid/transparent blocks and a world-ready hook. It does not yet support custom geometry, animated textures, recipes, entities, dimensions, or multiplayer server-side mod synchronisation. For multiplayer, every player must have compatible client mods installed; the server does not automatically distribute or execute mods.

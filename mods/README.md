# PicoCraft Mods — API v2

Place JavaScript modules in `mods/`. Mods are loaded from the start-menu Content Loadout before a world is created. The selected mod IDs are passed to that world; disabled mods may remain registered in memory but are excluded from that world's creative catalogue, recipes, and world generation.

## Included mods

- **Wild Garden** — meadow clover, bluebells, buttercups and wild flowers.
- **Forest Life** — glowcap mushrooms, pinecone clusters, moss sprouts and cave ferns.
- **Stoneworks** — basalt and slate building blocks with crafting recipes.

## API v2

A mod is an ES module with a default export:

```js
export default {
  id: "my-mod",
  name: "My Mod",
  version: "2.0.0",
  apiVersion: 2,
  blocks: [
    { name: "Blue Crystal", color: "#4b9fd5", solid: true },
    { name: "Glow Fern", color: "#55a866", solid: false, model: "plant" }
  ],
  recipes: [
    {
      name: "Polished Crystal",
      pattern: [["Blue Crystal", "Blue Crystal"]],
      output: { item: "Blue Crystal", count: 2 }
    }
  ],
  worldFeatures: [
    {
      block: "Glow Fern",
      biomes: ["forest", "lush_caves"],
      chance: 0.045,
      type: "surface"
    }
  ],
  onWorldReady(engine) {
    console.info("My Mod enabled", engine.version);
  }
};
```

Blocks receive IDs from 200 to 255. `model: "plant"` uses the crossed-quad plant renderer; other blocks use cube geometry. Recipe pattern cells may be zero, a custom block name, or a numeric built-in item ID. World features accept a custom plant block name, optional biome list, deterministic spawn chance (0–0.35), type `surface` or `cave`, and optional vertical limits.

## Notes

Mods are local JavaScript modules bundled with the extension. Only install mods you trust. Multiplayer does not yet distribute or verify mod code; players must have matching mods and compatible enabled content themselves. Custom block IDs are allocated when a mod registers, so keep the selected mod set consistent between clients.

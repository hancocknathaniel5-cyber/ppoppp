// PicoCraft Mod API v1 example.
// Load before creating a world with:
// await PicoCraft.loadMod('./mods/example-blocks.js');

export default {
  id: "picocraft.example.blocks",
  name: "Example Blocks",
  version: "1.0.0",
  apiVersion: 1,
  blocks: [
    { name: "Ruby Block", color: "#b52c52", solid: true },
    { name: "Glow Glass", color: "#78dbe8", solid: true, transparent: true },
    { name: "Cloud Block", color: "#e5f2ff", solid: false }
  ],
  onWorldReady(engine) {
    engine.showMessage("Example Blocks mod loaded");
  }
};

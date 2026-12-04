// PicoCraft Mod API v2 — Wild Garden
export default {
  id: "wild-garden",
  name: "Wild Garden",
  version: "2.0.0",
  apiVersion: 2,
  blocks: [
    { name:"Clover Patch", color:"#5b9b45", solid:false, model:"plant" },
    { name:"Bluebell", color:"#668bd4", solid:false, model:"plant" },
    { name:"Golden Buttercup", color:"#e4be48", solid:false, model:"plant" },
    { name:"Meadow Flower", color:"#d77ba7", solid:false, model:"plant" }
  ],
  worldFeatures: [
    { block:"Clover Patch", biomes:["plains","meadow","flower_forest"], chance:0.11, type:"surface" },
    { block:"Bluebell", biomes:["forest","birch","flower_forest"], chance:0.045, type:"surface" },
    { block:"Golden Buttercup", biomes:["meadow","plains"], chance:0.055, type:"surface" },
    { block:"Meadow Flower", biomes:["flower_forest","cherry","meadow"], chance:0.065, type:"surface" }
  ],
  onWorldReady(engine) {
    console.info("[Wild Garden] Meadow and woodland flora enabled.", engine.version);
  }
};

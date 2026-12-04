// PicoCraft Mod API v2 — Forest Life
export default {
  id: "forest-life",
  name: "Forest Life",
  version: "2.0.0",
  apiVersion: 2,
  blocks: [
    { name:"Glowcap Mushroom", color:"#b7a4df", solid:false, model:"plant" },
    { name:"Pinecone Cluster", color:"#9b7147", solid:false, model:"plant" },
    { name:"Moss Sprout", color:"#3f8350", solid:false, model:"plant" },
    { name:"Cave Fern", color:"#32734a", solid:false, model:"plant" }
  ],
  worldFeatures: [
    { block:"Glowcap Mushroom", biomes:["lush_caves","dripstone_caves"], chance:0.055, type:"cave", minY:-80, maxY:15 },
    { block:"Pinecone Cluster", biomes:["taiga","old_growth_taiga","grove"], chance:0.075, type:"surface" },
    { block:"Moss Sprout", biomes:["dark_forest","forest","swamp"], chance:0.06, type:"surface" },
    { block:"Cave Fern", biomes:["lush_caves"], chance:0.08, type:"cave", minY:-70, maxY:18 }
  ],
  onWorldReady(engine) {
    console.info("[Forest Life] Woodland details enabled.", engine.version);
  }
};

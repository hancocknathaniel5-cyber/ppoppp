// PicoCraft Mod API v2 — Stoneworks
export default {
  id: "stoneworks",
  name: "Stoneworks",
  version: "2.0.0",
  apiVersion: 2,
  blocks: [
    { name:"Basalt Rubble", color:"#444a50", solid:true },
    { name:"Polished Basalt", color:"#303a43", solid:true },
    { name:"Slate Bricks", color:"#505b65", solid:true },
    { name:"Quartzite", color:"#d7d1c5", solid:true }
  ],
  recipes: [
    { name:"Polished Basalt", pattern:[["Basalt Rubble","Basalt Rubble"],["Basalt Rubble","Basalt Rubble"]], output:{item:"Polished Basalt",count:4} },
    { name:"Slate Bricks", pattern:[["Polished Basalt","Polished Basalt"],["Polished Basalt","Polished Basalt"]], output:{item:"Slate Bricks",count:4} }
  ],
  onWorldReady(engine) {
    console.info("[Stoneworks] Masonry blocks and recipes enabled.", engine.version);
  }
};

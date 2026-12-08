#![no_std]

use picocraft_mod_sdk::{
    api_version, log, register_block, register_biome_json, register_entity_json,
    register_structure_json, register_terrain_modifier_json, BlockModel,
};

static BLOCK_NAME: &str = "Rust Crystal";
static GLOW_WISP: &str = r#"{
  "id":"glow_wisp",
  "name":"Glow Wisp",
  "model":"orb",
  "behaviour":"wander",
  "color":[0.35,0.82,1.0],
  "scale":0.9,
  "radius":0.18,
  "height":0.5,
  "health":6,
  "speed":0.42,
  "spawn":{"chance":0.06,"groupMin":1,"groupMax":2}
}"#;
static CRYSTAL_HIGHLANDS: &str = r#"{
  "id":"crystal_highlands",
  "name":"Crystal Highlands",
  "temperature":[0.18,0.46],
  "moisture":[0.25,0.58],
  "minY":22,
  "maxY":55,
  "topBlock":"Rust Crystal",
  "fillerBlock":"Stone",
  "terrainProfile":"ridges",
  "terrainStrength":4.0,
  "terrainScale":0.012,
  "priority":20
}"#;
static CRYSTAL_TERRAIN: &str = r#"{
  "id":"crystal-ridge-detail",
  "profile":"ridges",
  "minTemperature":0.18,
  "maxTemperature":0.46,
  "minMoisture":0.25,
  "maxMoisture":0.58,
  "minY":22,
  "maxY":55,
  "strength":2.0,
  "scale":0.009
}"#;

static MOSSY_SHRINE: &str = r#"{
  "id":"mossy_shrine",
  "gridSize":64,
  "chance":0.07,
  "biomes":["plains","forest","birch"],
  "blocks":[
    {"x":0,"y":0,"z":0,"block":"Cobblestone"},
    {"x":1,"y":0,"z":0,"block":"Cobblestone"},
    {"x":-1,"y":0,"z":0,"block":"Cobblestone"},
    {"x":0,"y":0,"z":1,"block":"Cobblestone"},
    {"x":0,"y":0,"z":-1,"block":"Cobblestone"},
    {"x":0,"y":1,"z":0,"block":"Rust Crystal"},
    {"x":0,"y":2,"z":0,"block":"Rust Crystal"}
  ]
}"#;

#[no_mangle]
pub extern "C" fn pc_mod_init(host_abi: u32) -> i32 {
    if host_abi != 3 || api_version() != 3 {
        return 1;
    }

    if register_block(BLOCK_NAME, [0.25, 0.72, 0.88], true, BlockModel::Cube).is_err() {
        return 2;
    }
    if register_entity_json(GLOW_WISP).is_err() {
        return 3;
    }
    if register_structure_json(MOSSY_SHRINE).is_err() {
        return 4;
    }
    if register_biome_json(CRYSTAL_HIGHLANDS).is_err() {
        return 5;
    }
    if register_terrain_modifier_json(CRYSTAL_TERRAIN).is_err() {
        return 6;
    }

    log("Rust Crystal, Glow Wisp, Mossy Shrine and Crystal Highlands registered.");
    0
}

#[panic_handler]
fn panic(_info: &core::panic::PanicInfo) -> ! {
    loop {
        core::hint::spin_loop();
    }
}

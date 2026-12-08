#![no_std]

//! Allocation-free helpers for BoxCraft Rust mods compiled to WebAssembly.
//! ABI v3 adds declarative custom biome and terrain-profile descriptors; v1/v2 remain supported.

#[link(wasm_import_module = "picocraft")]
extern "C" {
    fn pico_api_version() -> u32;
    fn pico_log(pointer: *const u8, length: u32);
    fn pico_register_block(name_pointer: *const u8, name_length: u32, red: f32, green: f32, blue: f32, solid: u32, model: u32) -> i32;
    fn pico_register_recipe_json(pointer: *const u8, length: u32) -> i32;
    fn pico_register_world_feature_json(pointer: *const u8, length: u32) -> i32;
    fn pico_register_entity_json(pointer: *const u8, length: u32) -> i32;
    fn pico_register_structure_json(pointer: *const u8, length: u32) -> i32;
    fn pico_register_biome_json(pointer: *const u8, length: u32) -> i32;
    fn pico_register_terrain_modifier_json(pointer: *const u8, length: u32) -> i32;
}

pub const ABI_VERSION: u32 = 3;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum BlockModel { Cube = 0, CrossedPlant = 1 }

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ModError { PayloadTooLarge, HostRejected }

fn checked_length(value: usize) -> Result<u32, ModError> {
    if value == 0 || value > 4096 || value > u32::MAX as usize {
        return Err(ModError::PayloadTooLarge);
    }
    Ok(value as u32)
}

pub fn api_version() -> u32 { unsafe { pico_api_version() } }

pub fn log(message: &str) {
    if let Ok(length) = checked_length(message.len()) {
        unsafe { pico_log(message.as_ptr(), length) };
    }
}

pub fn register_block(name: &str, color: [f32; 3], solid: bool, model: BlockModel) -> Result<u32, ModError> {
    if name.is_empty() || name.len() > 64 { return Err(ModError::PayloadTooLarge); }
    let result = unsafe {
        pico_register_block(name.as_ptr(), name.len() as u32, color[0], color[1], color[2], u32::from(solid), model as u32)
    };
    if result < 0 { Err(ModError::HostRejected) } else { Ok(result as u32) }
}

pub fn register_recipe_json(json: &str) -> Result<u32, ModError> {
    let length=checked_length(json.len())?;
    let result=unsafe { pico_register_recipe_json(json.as_ptr(),length) };
    if result<0 {Err(ModError::HostRejected)} else {Ok(result as u32)}
}

pub fn register_world_feature_json(json: &str) -> Result<u32, ModError> {
    let length=checked_length(json.len())?;
    let result=unsafe { pico_register_world_feature_json(json.as_ptr(),length) };
    if result<0 {Err(ModError::HostRejected)} else {Ok(result as u32)}
}

/// Register a custom entity using a bounded engine-owned behaviour descriptor.
pub fn register_entity_json(json: &str) -> Result<u32, ModError> {
    let length=checked_length(json.len())?;
    let result=unsafe { pico_register_entity_json(json.as_ptr(),length) };
    if result<0 {Err(ModError::HostRejected)} else {Ok(result as u32)}
}

/// Register a deterministic surface structure containing at most 64 blocks.
pub fn register_structure_json(json: &str) -> Result<u32, ModError> {
    let length=checked_length(json.len())?;
    let result=unsafe { pico_register_structure_json(json.as_ptr(),length) };
    if result<0 {Err(ModError::HostRejected)} else {Ok(result as u32)}
}

/// Register a biome with bounded temperature/moisture ranges and engine-owned surface blocks.
pub fn register_biome_json(json: &str) -> Result<u32, ModError> {
    let length=checked_length(json.len())?;
    let result=unsafe { pico_register_biome_json(json.as_ptr(),length) };
    if result<0 {Err(ModError::HostRejected)} else {Ok(result as u32)}
}

/// Register an engine-owned deterministic terrain profile for a climate/elevation range.
pub fn register_terrain_modifier_json(json: &str) -> Result<u32, ModError> {
    let length=checked_length(json.len())?;
    let result=unsafe { pico_register_terrain_modifier_json(json.as_ptr(),length) };
    if result<0 {Err(ModError::HostRejected)} else {Ok(result as u32)}
}

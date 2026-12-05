#![no_std]

//! Small, allocation-free helpers for PicoCraft Rust mods compiled to WebAssembly.
//! The host exposes only these functions through the versioned "picocraft" ABI.

#[link(wasm_import_module = "picocraft")]
extern "C" {
    fn pico_api_version() -> u32;
    fn pico_log(pointer: *const u8, length: u32);
    fn pico_register_block(
        name_pointer: *const u8,
        name_length: u32,
        red: f32,
        green: f32,
        blue: f32,
        solid: u32,
        model: u32,
    ) -> i32;
    fn pico_register_recipe_json(pointer: *const u8, length: u32) -> i32;
    fn pico_register_world_feature_json(pointer: *const u8, length: u32) -> i32;
}

pub const ABI_VERSION: u32 = 1;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum BlockModel {
    Cube = 0,
    CrossedPlant = 1,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ModError {
    PayloadTooLarge,
    HostRejected,
}

fn checked_length(value: usize) -> Result<u32, ModError> {
    if value == 0 || value > 4096 || value > u32::MAX as usize {
        return Err(ModError::PayloadTooLarge);
    }
    Ok(value as u32)
}

/// Returns the ABI version provided by the running PicoCraft host.
pub fn api_version() -> u32 {
    unsafe { pico_api_version() }
}

/// Writes a short diagnostic message to the mod loader's bounded log.
pub fn log(message: &str) {
    if let Ok(length) = checked_length(message.len()) {
        unsafe { pico_log(message.as_ptr(), length) };
    }
}

/// Registers a simple cube or crossed-plant block. The block name is limited
/// to 64 UTF-8 bytes by the host ABI.
pub fn register_block(
    name: &str,
    color: [f32; 3],
    solid: bool,
    model: BlockModel,
) -> Result<u32, ModError> {
    if name.is_empty() || name.len() > 64 {
        return Err(ModError::PayloadTooLarge);
    }
    let result = unsafe {
        pico_register_block(
            name.as_ptr(),
            name.len() as u32,
            color[0],
            color[1],
            color[2],
            u32::from(solid),
            model as u32,
        )
    };
    if result < 0 { Err(ModError::HostRejected) } else { Ok(result as u32) }
}

/// Registers a recipe using the same JSON descriptor shape as JavaScript API v2.
pub fn register_recipe_json(json: &str) -> Result<u32, ModError> {
    let length = checked_length(json.len())?;
    let result = unsafe { pico_register_recipe_json(json.as_ptr(), length) };
    if result < 0 { Err(ModError::HostRejected) } else { Ok(result as u32) }
}

/// Registers a deterministic surface/cave feature using the JavaScript API v2
/// worldFeatures descriptor format.
pub fn register_world_feature_json(json: &str) -> Result<u32, ModError> {
    let length = checked_length(json.len())?;
    let result = unsafe { pico_register_world_feature_json(json.as_ptr(), length) };
    if result < 0 { Err(ModError::HostRejected) } else { Ok(result as u32) }
}

#![no_std]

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
}

static BLOCK_NAME: &[u8] = b"Rust Crystal";

#[no_mangle]
pub extern "C" fn pc_mod_init(host_abi: u32) -> i32 {
    if host_abi != 1 {
        return 1;
    }

    let actual_abi = unsafe { pico_api_version() };
    if actual_abi != 1 {
        return 2;
    }

    let block_index = unsafe {
        pico_register_block(
            BLOCK_NAME.as_ptr(),
            BLOCK_NAME.len() as u32,
            0.25,
            0.72,
            0.88,
            1,
            0,
        )
    };

    if block_index < 0 {
        return 3;
    }

    let message = b"Rust Crystal block registered.";
    unsafe {
        pico_log(message.as_ptr(), message.len() as u32);
    }

    0
}

#[panic_handler]
fn panic(_info: &core::panic::PanicInfo) -> ! {
    loop {
        core::hint::spin_loop();
    }
}

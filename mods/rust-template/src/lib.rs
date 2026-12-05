#![no_std]

use picocraft_mod_sdk::{api_version, log, register_block, BlockModel};

static BLOCK_NAME: &str = "Rust Crystal";

#[no_mangle]
pub extern "C" fn pc_mod_init(host_abi: u32) -> i32 {
    if host_abi != 1 || api_version() != 1 {
        return 1;
    }

    let block = register_block(
        BLOCK_NAME,
        [0.25, 0.72, 0.88],
        true,
        BlockModel::Cube,
    );
    if block.is_err() {
        return 2;
    }

    log("Rust Crystal block registered.");
    0
}

#[panic_handler]
fn panic(_info: &core::panic::PanicInfo) -> ! {
    loop {
        core::hint::spin_loop();
    }
}

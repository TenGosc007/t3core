//! Generates the JavaScript glue and type declarations for the engine module.
//!
//! This does the work of the `wasm-bindgen` command. As a workspace member its
//! version comes from `Cargo.lock`, so contributors install nothing but Rust.
//!
//! Usage: `cargo run -p bindgen -- <input.wasm> <output directory>`

use anyhow::{Context, Result};
use wasm_bindgen_cli_support::Bindgen;

fn main() -> Result<()> {
    let mut args = std::env::args().skip(1);
    let input = args.next().context("missing the path of the .wasm file")?;
    let output = args.next().context("missing the output directory")?;

    Bindgen::new()
        .input_path(input)
        .out_name("engine")
        // An ES module whose init function takes the bytes of the module.
        .web(true)?
        // t3core always passes the bytes. The default path would add
        // `new URL("engine_bg.wasm", import.meta.url)`, which bundlers of
        // applications try to resolve.
        .omit_default_module_path(true)
        .typescript(true)
        .generate(output)
}

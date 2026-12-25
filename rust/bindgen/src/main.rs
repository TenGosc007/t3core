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
        // Only the bindings: t3core instantiates the module itself. The loader of
        // the `web` target handles URLs too, and its check for `Response` makes
        // Node.js load its fetch implementation, which delays the first move.
        .bundler(true)?
        .typescript(true)
        // Function names help only in a debugger and are a fifth of the module.
        .remove_name_section(true)
        .generate(output)
}

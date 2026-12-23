//! The functions JavaScript can call.
//!
//! Keep this file thin: it converts JavaScript values into Rust types and
//! calls the search modules, which know nothing about WebAssembly and are
//! tested natively with `cargo test`. Every call copies the board across the
//! boundary once, so a function must do the whole search of a move, never a
//! single step of it.

pub mod classic;

use wasm_bindgen::prelude::*;

/// Finds the best moves of the AI on the classic 3x3 board.
///
/// `board` has nine cells: 0 is empty, 1 is the AI and 2 is its opponent.
/// Returns every move with the best score, in the engine's move order, so the
/// caller breaks ties with its own random generator. The list is empty when
/// the board is full.
#[wasm_bindgen(js_name = classicBestMoves)]
pub fn classic_best_moves(board: &[u8], max_depth: u8) -> Result<Vec<u8>, JsError> {
    let mut board = classic::parse_board(board).map_err(|message| JsError::new(&message))?;
    Ok(classic::best_moves(&mut board, max_depth))
}

//! The functions JavaScript can call.
//!
//! Keep this file thin: it converts JavaScript values into Rust types and
//! calls the search modules, which know nothing about WebAssembly and are
//! tested natively with `cargo test`. Every call copies the board across the
//! boundary once, so a function must do the whole search of a move, never a
//! single step of it.

pub mod board;
pub mod classic;
pub mod line_position;
pub mod lines;

use std::cell::RefCell;
use std::rc::Rc;

use line_position::{Geometry, LinePosition};
use wasm_bindgen::prelude::*;

thread_local! {
    /// Boards seen so far. Listing the windows takes longer than a shallow
    /// search, and there are only as many boards as t3core has variants.
    static GEOMETRIES: RefCell<Vec<Rc<Geometry>>> = const { RefCell::new(Vec::new()) };
}

/// The geometry of a board, created on the first call for its size.
fn geometry(rows: usize, columns: usize, win_length: usize) -> Result<Rc<Geometry>, JsError> {
    GEOMETRIES.with_borrow_mut(|known| {
        if let Some(geometry) = known
            .iter()
            .find(|geometry| geometry.is_for(rows, columns, win_length))
        {
            return Ok(Rc::clone(geometry));
        }
        let geometry = Rc::new(Geometry::new(rows, columns, win_length).map_err(js_error)?);
        known.push(Rc::clone(&geometry));
        Ok(geometry)
    })
}

/// Turns an error of the search modules into a JavaScript `Error`.
fn js_error(message: String) -> JsError {
    JsError::new(&message)
}

/// Finds the best moves of the AI on the classic 3x3 board.
///
/// `board` has nine cells: 0 is empty, 1 is the AI and 2 is its opponent.
/// Returns every move with the best score, in the engine's move order, so the
/// caller breaks ties with its own random generator. The list is empty when
/// the board is full.
#[wasm_bindgen(js_name = classicBestMoves)]
pub fn classic_best_moves(board: &[u8], max_depth: u8) -> Result<Vec<u8>, JsError> {
    let mut board = classic::parse_board(board).map_err(js_error)?;
    Ok(classic::best_moves(&mut board, max_depth))
}

/// Finds the best moves of the AI on a board where `win_length` in a row win.
///
/// `board` has `rows * columns` cells with the same values as in
/// `classicBestMoves`. The search is `max_depth` moves deep and considers only
/// cells within `radius` of a symbol; `threats` makes it read lines that are
/// one symbol short. Returns every move with the best score, the most
/// promising first. The list is empty when the board is full.
#[wasm_bindgen(js_name = lineBestMoves)]
pub fn line_best_moves(
    board: &[u8],
    rows: usize,
    columns: usize,
    win_length: usize,
    max_depth: u8,
    radius: usize,
    threats: bool,
) -> Result<Vec<u8>, JsError> {
    let geometry = geometry(rows, columns, win_length)?;
    let mut position = line_position(&geometry, board)?;
    let settings = lines::Settings {
        max_depth,
        radius,
        threats,
    };
    Ok(to_js(lines::best_moves(&mut position, settings)))
}

/// Lists the empty cells next to a symbol, the most promising first, or the
/// center of an empty board. The caller picks its mistakes from them.
#[wasm_bindgen(js_name = lineNearbyMoves)]
pub fn line_nearby_moves(
    board: &[u8],
    rows: usize,
    columns: usize,
    win_length: usize,
) -> Result<Vec<u8>, JsError> {
    let geometry = geometry(rows, columns, win_length)?;
    Ok(to_js(line_position(&geometry, board)?.candidates(1)))
}

fn line_position<'a>(geometry: &'a Geometry, board: &[u8]) -> Result<LinePosition<'a>, JsError> {
    board::parse_cells(board)
        .and_then(|cells| LinePosition::new(geometry, &cells))
        .map_err(js_error)
}

/// `Geometry` allows at most 256 cells, so every index fits a byte.
fn to_js(cells: Vec<usize>) -> Vec<u8> {
    cells.into_iter().map(|cell| cell as u8).collect()
}

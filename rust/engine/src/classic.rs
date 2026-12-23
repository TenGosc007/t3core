//! Alpha-beta search of the classic 3x3 board.
//!
//! A port of `src/ai/engines/alphabeta/alphaBeta.ts`. Both must return the same
//! scores: `src/tests/ai/rustAlphaBeta.test.ts` compares them on every
//! reachable position.

/// One cell of the board.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cell {
    Empty,
    Ai,
    Opponent,
}

pub const CELLS: usize = 9;

/// Nine cells, row by row.
pub type Board = [Cell; CELLS];

type Score = i32;

const WIN_SCORE: Score = 10;
const LOSS_SCORE: Score = -10;
const DRAW_SCORE: Score = 0;

/// Center, corners, edges: likely good moves first, so more branches are cut.
const MOVE_ORDER: [usize; CELLS] = [4, 0, 2, 6, 8, 1, 3, 5, 7];

const LINES: [[usize; 3]; 8] = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
];

/// Reads a board from the numbers JavaScript sends: 0 empty, 1 AI, 2 opponent.
pub fn parse_board(values: &[u8]) -> Result<Board, String> {
    if values.len() != CELLS {
        return Err(format!("expected {CELLS} cells, got {}", values.len()));
    }
    let mut board = [Cell::Empty; CELLS];
    for (cell, value) in board.iter_mut().zip(values) {
        *cell = match value {
            0 => Cell::Empty,
            1 => Cell::Ai,
            2 => Cell::Opponent,
            other => return Err(format!("unknown cell value {other}")),
        };
    }
    Ok(board)
}

/// Every move with the best score, in `MOVE_ORDER`.
///
/// The board is changed during the search and restored before returning.
pub fn best_moves(board: &mut Board, max_depth: u8) -> Vec<u8> {
    let mut best_score = Score::MIN;
    let mut best = Vec::new();
    for index in MOVE_ORDER {
        if board[index] != Cell::Empty {
            continue;
        }
        board[index] = Cell::Ai;
        // A full window for every move keeps the scores exact, and so the ties.
        let score = search(board, 1, Score::MIN, Score::MAX, Cell::Opponent, max_depth);
        board[index] = Cell::Empty;

        if score > best_score {
            best_score = score;
            best.clear();
        }
        if score == best_score {
            best.push(index as u8);
        }
    }
    best
}

/// Scores the position for the AI, with `to_move` to play after `depth` moves.
///
/// `alpha` is the score the AI can already force elsewhere, `beta` the one the
/// opponent can. Once they meet, the rest of this position cannot matter.
fn search(
    board: &mut Board,
    depth: u8,
    mut alpha: Score,
    mut beta: Score,
    to_move: Cell,
    max_depth: u8,
) -> Score {
    // An earlier win and a later loss score higher.
    match winner(board) {
        Some(Cell::Ai) => return WIN_SCORE - Score::from(depth),
        Some(_) => return LOSS_SCORE + Score::from(depth),
        None => {}
    }
    if depth >= max_depth || !board.contains(&Cell::Empty) {
        return DRAW_SCORE;
    }

    let maximizing = to_move == Cell::Ai;
    let next = if maximizing { Cell::Opponent } else { Cell::Ai };
    let mut best = if maximizing { Score::MIN } else { Score::MAX };
    for index in MOVE_ORDER {
        if board[index] != Cell::Empty {
            continue;
        }
        board[index] = to_move;
        let score = search(board, depth + 1, alpha, beta, next, max_depth);
        board[index] = Cell::Empty;

        if maximizing {
            best = best.max(score);
            alpha = alpha.max(best);
        } else {
            best = best.min(score);
            beta = beta.min(best);
        }
        if beta <= alpha {
            break;
        }
    }
    best
}

/// The player with three in a row, if any.
fn winner(board: &Board) -> Option<Cell> {
    LINES.iter().find_map(|&[a, b, c]| {
        let owner = board[a];
        (owner != Cell::Empty && owner == board[b] && owner == board[c]).then_some(owner)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Parses a drawing such as `"XX. OO. ..."`: X is the AI, O its opponent.
    fn board(drawing: &str) -> Board {
        let values: Vec<u8> = drawing
            .chars()
            .filter(|character| !character.is_whitespace())
            .map(|character| match character {
                'X' => 1,
                'O' => 2,
                _ => 0,
            })
            .collect();
        parse_board(&values).unwrap()
    }

    #[test]
    fn takes_a_win_before_blocking() {
        assert_eq!(best_moves(&mut board("XX. OO. ..."), 9), [2]);
    }

    #[test]
    fn blocks_a_loss() {
        assert_eq!(best_moves(&mut board("OO. X.. ..."), 9), [2]);
    }

    #[test]
    fn one_ply_does_not_see_the_loss() {
        assert_eq!(best_moves(&mut board("OO. X.. ..."), 1), [4, 2, 6, 8, 5, 7]);
    }

    #[test]
    fn every_opening_move_draws() {
        assert_eq!(best_moves(&mut board("... ... ..."), 9).len(), CELLS);
    }

    #[test]
    fn a_full_board_has_no_moves() {
        assert!(best_moves(&mut board("XOX XOX OXO"), 9).is_empty());
    }

    #[test]
    fn restores_the_board() {
        let mut position = board("XO. ... ...");
        best_moves(&mut position, 9);
        assert_eq!(position, board("XO. ... ..."));
    }

    #[test]
    fn rejects_malformed_boards() {
        assert!(parse_board(&[0; 8]).is_err());
        assert!(parse_board(&[3; CELLS]).is_err());
    }
}

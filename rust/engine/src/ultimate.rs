//! Depth-limited alpha-beta search of ultimate-9x9.
//!
//! A port of `src/ai/engines/alphabeta/ultimateSearch.ts`. Both must find the
//! same moves: `src/tests/ai/rustAlphaBeta.test.ts` compares them.

use crate::line_position::{Score, Side};
use crate::ultimate_position::UltimatePosition;

/// Far above any heuristic total, so a found win or loss always dominates.
const WIN_SCORE: Score = 1_000_000_000;

/// Above any score. Unlike `Score::MIN`, it can be negated.
const INFINITY: Score = Score::MAX;

/// Every move with the best score, the most promising first.
///
/// The position is changed during the search and restored before returning.
pub fn best_moves(position: &mut UltimatePosition, max_depth: u8) -> Vec<usize> {
    let mut best_score = -INFINITY;
    let mut best = Vec::new();
    for cell in position.ordered_moves(Side::Ai) {
        // Scores are integers, so a window just below the best keeps ties exact
        // while still cutting moves that cannot reach it.
        let alpha = if best.is_empty() {
            -INFINITY
        } else {
            best_score - 1
        };
        let (won, previous) = position.place(cell, Side::Ai);
        let score = if won {
            WIN_SCORE - 1
        } else {
            -search(position, max_depth, 1, -INFINITY, -alpha, Side::Opponent)
        };
        position.remove(cell, Side::Ai, previous);
        if score > best_score {
            best_score = score;
            best.clear();
        }
        if score == best_score {
            best.push(cell);
        }
    }
    best
}

/// Scores the position for `side`, the player to move after `depth` moves.
///
/// `alpha` is the score `side` can already force elsewhere, and `beta` the most
/// the other player allows. Once they meet, the rest cannot matter.
fn search(
    position: &mut UltimatePosition,
    max_depth: u8,
    depth: u8,
    mut alpha: Score,
    beta: Score,
    side: Side,
) -> Score {
    if position.is_drawn() {
        return 0;
    }
    if position.can_win(side) {
        return WIN_SCORE - Score::from(depth);
    }
    if depth >= max_depth {
        return position.score(side);
    }
    let mut best = -INFINITY;
    for cell in position.ordered_moves(side) {
        // `side` cannot win with this move, or the check above had found it.
        let (_, previous) = position.place(cell, side);
        let score = -search(position, max_depth, depth + 1, -beta, -alpha, side.other());
        position.remove(cell, side, previous);
        best = best.max(score);
        alpha = alpha.max(best);
        if alpha >= beta {
            break;
        }
    }
    best
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::board::draw;

    /// X owns the first two small boards of the top row and two cells of the third.
    const ONE_BOARD_SHORT: &str = "
        XXX XXX XX.
        ... ... ...
        ... ... ...
        O.. ... ...
        ... O.. ...
        ... ... ...
        O.. O.. O..
        .O. .O. ...
        ... ... ...";

    #[test]
    fn wins_the_game_when_sent_to_the_deciding_board() {
        // The last move, the top right cell of a small board, points to the third one.
        let mut position = UltimatePosition::new(&draw(ONE_BOARD_SHORT), Some(29)).unwrap();
        for depth in 1..=4 {
            assert_eq!(best_moves(&mut position, depth), [8]);
        }
    }

    #[test]
    fn restores_the_position() {
        let mut position = UltimatePosition::new(&draw(ONE_BOARD_SHORT), Some(30)).unwrap();
        let before = position.clone();
        assert!(!best_moves(&mut position, 4).is_empty());
        assert_eq!(position, before);
    }
}

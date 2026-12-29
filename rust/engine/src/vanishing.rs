//! Depth-limited alpha-beta search of the boards where symbols vanish.
//!
//! A port of `src/ai/engines/alphabeta/vanishingSearch.ts`. Both must find the
//! same moves: `src/tests/ai/rustAlphaBeta.test.ts` compares them. There is no
//! table of scored positions as in `lines.rs`: a position includes the order of
//! the symbols, so other orders of the same moves lead to other positions.

use crate::line_position::{Score, Side};
use crate::lines::Settings;
use crate::vanishing_position::{Defense, VanishingPosition};

/// Far above any heuristic total, so a found win or loss always dominates.
const WIN_SCORE: Score = 1_000_000_000;

/// Above any score. Unlike `Score::MIN`, it can be negated.
const INFINITY: Score = Score::MAX;

/// Every move with the best score, the most promising first.
///
/// The position is changed during the search and restored before returning.
pub fn best_moves(position: &mut VanishingPosition, settings: Settings) -> Vec<usize> {
    let mut best_score = -INFINITY;
    let mut best = Vec::new();
    for cell in position.candidates(settings.radius) {
        // Scores are integers, so a window just below the best keeps ties exact
        // while still cutting moves that cannot reach it.
        let alpha = if best.is_empty() {
            -INFINITY
        } else {
            best_score - 1
        };
        let score = play(position, settings, cell, 0, alpha, INFINITY, Side::Ai);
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

/// Scores the move of `side` to `cell`, from its own point of view, after
/// `depth` moves of the search.
fn play(
    position: &mut VanishingPosition,
    settings: Settings,
    cell: usize,
    depth: u8,
    alpha: Score,
    beta: Score,
    side: Side,
) -> Score {
    let (won, undo) = position.place(cell, side);
    let score = if won {
        // An earlier win scores higher. The AI's first move and the reply to it
        // both count as one, as in the TypeScript engine.
        WIN_SCORE - Score::from(depth.max(1))
    } else {
        -search(position, settings, depth + 1, -beta, -alpha, side.other())
    };
    position.undo(side, undo);
    score
}

/// Scores the position for `side`, the player to move after `depth` moves.
///
/// `alpha` is the score `side` can already force elsewhere, and `beta` the most
/// the other player allows. Once they meet, the rest cannot matter.
fn search(
    position: &mut VanishingPosition,
    settings: Settings,
    depth: u8,
    mut alpha: Score,
    beta: Score,
    side: Side,
) -> Score {
    let mut block = None;
    if settings.threats {
        if position.can_win(side) {
            return WIN_SCORE - Score::from(depth);
        }
        match position.defense(side) {
            Defense::Lost => return Score::from(depth) + 1 - WIN_SCORE,
            Defense::Block(cell) => block = Some(cell),
            Defense::None => {}
        }
    }
    if depth >= settings.max_depth {
        return position.score(side);
    }
    // Any move but the block of a threat loses with the next one, so only the
    // block is searched.
    if let Some(cell) = block {
        return play(position, settings, cell, depth, alpha, beta, side);
    }
    let mut best = -INFINITY;
    for cell in position.candidates(settings.radius) {
        best = best.max(play(position, settings, cell, depth, alpha, beta, side));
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
    use crate::line_position::Geometry;

    fn moves(played: &[u8], max_depth: u8) -> Vec<usize> {
        let geometry = Geometry::new(3, 3, 3).unwrap();
        let mut position = VanishingPosition::new(&geometry, 3, played).unwrap();
        let settings = Settings {
            max_depth,
            radius: 2,
            threats: true,
        };
        best_moves(&mut position, settings)
    }

    #[test]
    fn takes_a_win_and_blocks_a_loss() {
        for depth in 1..=6 {
            assert_eq!(moves(&[0, 4, 1, 8], depth), [2]);
            assert_eq!(moves(&[0, 4, 1], depth), [2]);
        }
    }

    #[test]
    fn a_full_search_opens_in_the_middle_of_an_edge() {
        // The only openings that win by force.
        assert_eq!(moves(&[], 17), [1, 3, 5, 7]);
    }
}

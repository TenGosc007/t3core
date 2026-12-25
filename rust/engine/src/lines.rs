//! Depth-limited alpha-beta search of the larger boards, which are too big for
//! a full search. Positions at the depth limit are scored by a line heuristic.
//!
//! A port of `src/ai/engines/alphabeta/heuristicSearch.ts`. Both must find the
//! same moves: `src/tests/ai/rustAlphaBeta.test.ts` compares them.

use crate::line_position::{LinePosition, Score, Side};

/// Search settings of one level.
#[derive(Clone, Copy)]
pub struct Settings {
    /// Moves searched, counting the AI's own; deeper positions are scored.
    pub max_depth: u8,
    /// Only empty cells within this many cells of a symbol are searched.
    pub radius: usize,
    /// Whether scored positions also read threats: a line one symbol short wins
    /// for the player to move, and two of the waiting player cannot both be blocked.
    pub threats: bool,
}

/// Far above any heuristic total, so a found win or loss always dominates.
const WIN_SCORE: Score = 1_000_000_000;

/// Above any score. Unlike `Score::MIN`, it can be negated.
const INFINITY: Score = Score::MAX;

/// Every move with the best score, the most promising first.
///
/// The position is changed during the search and restored before returning.
pub fn best_moves(position: &mut LinePosition, settings: Settings) -> Vec<usize> {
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
    position: &mut LinePosition,
    settings: Settings,
    cell: usize,
    depth: u8,
    alpha: Score,
    beta: Score,
    side: Side,
) -> Score {
    let totals = position.totals();
    let won = position.place(cell, side);
    let score = if won {
        // An earlier win scores higher. The AI's first move and the reply to it
        // both count as one, as in the TypeScript engine.
        WIN_SCORE - Score::from(depth.max(1))
    } else {
        // What is good for the other player is bad for this one, so the score
        // and the bounds change their sign (negamax).
        -search(position, settings, depth + 1, -beta, -alpha, side.other())
    };
    position.remove(cell, side, totals);
    score
}

/// Scores the position for `side`, the player to move after `depth` moves.
///
/// `alpha` is the score `side` can already force elsewhere, and `beta` the most
/// the other player allows. Once they meet, the rest cannot matter.
fn search(
    position: &mut LinePosition,
    settings: Settings,
    depth: u8,
    mut alpha: Score,
    beta: Score,
    side: Side,
) -> Score {
    if position.is_full() || position.is_drawn(side) {
        return 0;
    }
    if depth >= settings.max_depth {
        return evaluate(position, settings, depth, side);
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

/// Scores a position at the depth limit for `side`, the player to move.
///
/// With threats, `side` completes a line with this move, or loses to a double
/// threat one move later. Both score like a win found by the search.
fn evaluate(position: &LinePosition, settings: Settings, depth: u8, side: Side) -> Score {
    if settings.threats {
        if position.has_threat(side) {
            return WIN_SCORE - Score::from(depth);
        }
        if position.has_double_threat(side.other()) {
            return Score::from(depth) + 1 - WIN_SCORE;
        }
    }
    side.sign() * position.score()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::board::draw;
    use crate::line_position::Geometry;

    fn moves(drawing: &str, max_depth: u8, threats: bool) -> Vec<usize> {
        let geometry = Geometry::new(5, 5, 4).unwrap();
        let mut position = LinePosition::new(&geometry, &draw(drawing)).unwrap();
        let settings = Settings {
            max_depth,
            radius: 1,
            threats,
        };
        best_moves(&mut position, settings)
    }

    #[test]
    fn opens_in_the_center() {
        assert_eq!(moves("..... ..... ..... ..... .....", 4, true), [12]);
    }

    #[test]
    fn takes_a_win_before_blocking() {
        for depth in 1..=5 {
            assert_eq!(moves("XXX.. OOO.. ..... ..... .....", depth, true), [3]);
        }
    }

    #[test]
    fn blocks_a_loss() {
        assert_eq!(moves("OOO.. X.... X.... ..... .....", 2, false), [3]);
    }

    #[test]
    fn builds_a_double_threat() {
        // Three in a row with both ends open cannot be blocked.
        let best = moves("..... ..... .XX.. ..... O...O", 4, true);
        assert!(best.contains(&13), "{best:?}");
    }

    #[test]
    fn a_full_board_has_no_moves() {
        assert!(moves("XOXOX XOXOX OXOXO OXOXO XOXOX", 4, true).is_empty());
    }
}

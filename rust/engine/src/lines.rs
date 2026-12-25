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
    let mut search = Search {
        position,
        settings,
        table: Table::new(settings.max_depth),
    };
    let mut best_score = -INFINITY;
    let mut best = Vec::new();
    for cell in search.position.candidates(settings.radius) {
        // Scores are integers, so a window just below the best keeps ties exact
        // while still cutting moves that cannot reach it.
        let alpha = if best.is_empty() {
            -INFINITY
        } else {
            best_score - 1
        };
        let score = search.play(cell, 0, alpha, INFINITY, Side::Ai);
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

/// What a search found out about a position.
#[derive(Clone, Copy)]
enum Known {
    Exactly(Score),
    AtLeast(Score),
    AtMost(Score),
}

/// Positions already scored in this search, which other orders of the same
/// moves reach again. They always have the same number of symbols, and so the
/// same depth, so a score can be reused without checking either.
struct Table {
    /// The position's hash and its score. A new position replaces an old one
    /// in the same place. Empty for a shallow search, which has few repeats.
    entries: Vec<(u64, Known)>,
}

impl Table {
    const SIZE: usize = 1 << 15;
    /// The shallowest search that gains more than clearing the table costs.
    const MIN_DEPTH: u8 = 5;

    fn new(max_depth: u8) -> Table {
        let size = if max_depth < Table::MIN_DEPTH {
            0
        } else {
            Table::SIZE
        };
        Table {
            entries: vec![(0, Known::AtLeast(-INFINITY)); size],
        }
    }

    fn get(&self, hash: u64) -> Option<Known> {
        let &(owner, known) = self.entries.get(hash as usize % Table::SIZE)?;
        (owner == hash).then_some(known)
    }

    fn set(&mut self, hash: u64, known: Known) {
        if let Some(entry) = self.entries.get_mut(hash as usize % Table::SIZE) {
            *entry = (hash, known);
        }
    }
}

struct Search<'a, 'g> {
    position: &'a mut LinePosition<'g>,
    settings: Settings,
    table: Table,
}

impl Search<'_, '_> {
    /// Scores the move of `side` to `cell`, from its own point of view, after
    /// `depth` moves of the search.
    fn play(&mut self, cell: usize, depth: u8, alpha: Score, beta: Score, side: Side) -> Score {
        let totals = self.position.totals();
        let won = self.position.place(cell, side);
        let score = if won {
            // An earlier win scores higher. The AI's first move and the reply to it
            // both count as one, as in the TypeScript engine.
            WIN_SCORE - Score::from(depth.max(1))
        } else {
            // What is good for the other player is bad for this one, so the score
            // and the bounds change their sign (negamax).
            -self.search(depth + 1, -beta, -alpha, side.other())
        };
        self.position.remove(cell, side, totals);
        score
    }

    /// Scores the position for `side`, the player to move after `depth` moves.
    ///
    /// `alpha` is the score `side` can already force elsewhere, and `beta` the
    /// most the other player allows. Once they meet, the rest cannot matter.
    fn search(&mut self, depth: u8, alpha: Score, beta: Score, side: Side) -> Score {
        if self.position.is_full() || self.position.is_drawn(side) {
            return 0;
        }
        if self.settings.threats
            && let Some(score) = score_threats(self.position, depth, side)
        {
            return score;
        }
        if depth >= self.settings.max_depth {
            return side.sign() * self.position.score();
        }
        // Any move but the block of a single threat loses with the next one, so
        // only the block is searched.
        if self.settings.threats
            && let Some(cell) = self.position.winning_cell(side.other())
        {
            return self.play(cell, depth, alpha, beta, side);
        }

        let hash = self.position.hash();
        match self.table.get(hash) {
            Some(Known::Exactly(score)) => return score,
            Some(Known::AtLeast(score)) if score >= beta => return score,
            Some(Known::AtMost(score)) if score <= alpha => return score,
            _ => {}
        }
        let score = self.search_moves(depth, alpha, beta, side);
        self.table.set(
            hash,
            if score >= beta {
                Known::AtLeast(score)
            } else if score <= alpha {
                Known::AtMost(score)
            } else {
                Known::Exactly(score)
            },
        );
        score
    }

    /// The best score among the candidate moves of `side`.
    fn search_moves(&mut self, depth: u8, mut alpha: Score, beta: Score, side: Side) -> Score {
        let mut best = -INFINITY;
        for cell in self.position.candidates(self.settings.radius) {
            best = best.max(self.play(cell, depth, alpha, beta, side));
            alpha = alpha.max(best);
            if alpha >= beta {
                break;
            }
        }
        best
    }
}

/// The score for `side`, the player to move, when lines one symbol short decide
/// the game: `side` completes its own with this move, and otherwise loses to a
/// double threat one move later, because one block cannot stop it.
fn score_threats(position: &LinePosition, depth: u8, side: Side) -> Option<Score> {
    if position.has_threat(side) {
        return Some(WIN_SCORE - Score::from(depth));
    }
    position
        .has_double_threat(side.other())
        .then(|| Score::from(depth) + 1 - WIN_SCORE)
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

//! A position on a board where a player keeps a limited number of symbols.
//!
//! A port of `src/ai/engines/vanishingPosition.ts`. When a player at the limit
//! places a symbol, the oldest one vanishes in the same move. A symbol about to
//! vanish counts for nothing its owner does next, but its cell stays occupied
//! until then, so the owner cannot use it to block a line.

use crate::line_position::{Geometry, LinePosition, Score, Side, Totals};

/// What the player to move, who cannot win now, must do about the next move of
/// the other player.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Defense {
    /// The other player has no winning move.
    None,
    /// Only a symbol on this cell stops the other player.
    Block(usize),
    /// No legal move stops the other player.
    Lost,
}

/// What [`VanishingPosition::undo`] needs to take a move back.
pub struct Undo {
    totals: Totals,
    vanished: Option<usize>,
}

pub struct VanishingPosition<'a> {
    line: LinePosition<'a>,
    limit: usize,
    /// Cells each side has played, oldest first, indexed by `Side`. The last
    /// `limit` of them are on the board.
    moves: [Vec<usize>; 2],
}

impl<'a> VanishingPosition<'a> {
    /// Builds the position after `moves`, oldest first, with the AI to move. The
    /// players alternate, so the opponent made the last one. Moves whose symbols
    /// have vanished may be left out.
    pub fn new(
        geometry: &'a Geometry,
        limit: usize,
        moves: &[u8],
    ) -> Result<VanishingPosition<'a>, String> {
        if limit == 0 || 2 * limit >= geometry.size() {
            return Err(format!("unsupported limit of {limit} symbols"));
        }
        let mut position = VanishingPosition {
            line: LinePosition::empty(geometry),
            limit,
            moves: [Vec::new(), Vec::new()],
        };
        let mut side = if moves.len().is_multiple_of(2) {
            Side::Ai
        } else {
            Side::Opponent
        };
        for &cell in moves {
            let cell = usize::from(cell);
            if !position.line.is_free(cell) {
                return Err(format!(
                    "the moves use cell {cell} twice or outside the board"
                ));
            }
            position.place(cell, side);
            side = side.other();
        }
        Ok(position)
    }

    /// The heuristic score for `side`.
    pub fn score(&self, side: Side) -> Score {
        side.sign() * self.line.score()
    }

    /// The cell of the symbol that the next move of `side` removes.
    fn oldest(&self, side: Side) -> Option<usize> {
        let moves = &self.moves[side as usize];
        moves
            .len()
            .checked_sub(self.limit)
            .map(|index| moves[index])
    }

    /// Plays a move; returns whether it wins and what takes it back.
    pub fn place(&mut self, cell: usize, side: Side) -> (bool, Undo) {
        let undo = Undo {
            totals: self.line.totals(),
            vanished: self.oldest(side),
        };
        if let Some(oldest) = undo.vanished {
            self.line.lift(oldest, side);
        }
        self.moves[side as usize].push(cell);
        (self.line.place(cell, side), undo)
    }

    /// Takes back the latest move of `side`.
    pub fn undo(&mut self, side: Side, undo: Undo) {
        if let Some(cell) = self.moves[side as usize].pop() {
            self.line.remove(cell, side, undo.totals);
        }
        if let Some(oldest) = undo.vanished {
            self.line.put_back(oldest, side);
        }
    }

    /// The cells where the next move of `side` wins; a cell can appear twice.
    fn winning_cells(&self, side: Side) -> impl Iterator<Item = usize> {
        self.line.winning_cells_without(side, self.oldest(side))
    }

    pub fn can_win(&self, side: Side) -> bool {
        self.line.has_threat(side) && self.winning_cells(side).next().is_some()
    }

    /// What `side`, the player to move without a winning move, must do.
    pub fn defense(&self, side: Side) -> Defense {
        let other = side.other();
        if let Some(own) = self.oldest(side)
            && self.line.opens_window(own, side, self.oldest(other))
        {
            return Defense::Lost;
        }
        if !self.line.has_threat(other) {
            return Defense::None;
        }
        let mut cells = self.winning_cells(other);
        match cells.next() {
            None => Defense::None,
            Some(first) if cells.all(|cell| cell == first) => Defense::Block(first),
            Some(_) => Defense::Lost,
        }
    }

    /// Empty cells worth playing, the most promising first. With a radius that
    /// covers the 3x3 board this includes every cell of an empty one, where only
    /// some openings win.
    pub fn candidates(&self, radius: usize) -> Vec<usize> {
        if self.line.is_empty() && radius > 1 {
            return self.line.empty_cells(|_| true);
        }
        self.line.candidates(radius)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn geometry() -> Geometry {
        Geometry::new(3, 3, 3).unwrap()
    }

    #[test]
    fn the_oldest_symbol_vanishes_and_comes_back() {
        let geometry = geometry();
        let mut position = VanishingPosition::new(&geometry, 3, &[0, 3, 1, 4, 5, 2]).unwrap();
        assert_eq!(position.oldest(Side::Ai), Some(0));
        assert_eq!(position.candidates(2).len(), 3);
        let before = position.line.clone();
        let (won, undo) = position.place(6, Side::Ai);
        assert!(!won);
        assert!(position.line.is_free(0));
        position.undo(Side::Ai, undo);
        assert!(position.line == before);
    }

    #[test]
    fn the_totals_match_a_position_built_from_the_symbols_left() {
        let geometry = geometry();
        let long = VanishingPosition::new(&geometry, 3, &[8, 6, 0, 3, 1, 4, 5, 2]).unwrap();
        let short = VanishingPosition::new(&geometry, 3, &[0, 3, 1, 4, 5, 2]).unwrap();
        assert!(long.line == short.line);
    }

    #[test]
    fn a_line_with_the_oldest_symbol_is_no_threat() {
        let geometry = geometry();
        // The AI holds 0, 1 and 5, but 0 vanishes before 2 completes the row.
        let position = VanishingPosition::new(&geometry, 3, &[0, 4, 1, 3, 5, 7]).unwrap();
        assert!(!position.can_win(Side::Ai));
        // Below the limit nothing vanishes, so the same row does win.
        let position = VanishingPosition::new(&geometry, 3, &[0, 4, 1, 3]).unwrap();
        assert!(position.can_win(Side::Ai));
    }

    #[test]
    fn the_own_oldest_symbol_cannot_block() {
        let geometry = geometry();
        // The opponent holds 0, 4 and 5 and keeps 4 and 5. The only block of the
        // middle row is 3, the cell of the AI's own oldest symbol.
        let position = VanishingPosition::new(&geometry, 3, &[3, 0, 1, 4, 8, 5]).unwrap();
        assert!(!position.can_win(Side::Ai));
        assert_eq!(position.defense(Side::Ai), Defense::Lost);
    }

    #[test]
    fn rejects_impossible_moves() {
        let geometry = geometry();
        assert!(VanishingPosition::new(&geometry, 3, &[0, 0]).is_err());
        assert!(VanishingPosition::new(&geometry, 3, &[9]).is_err());
        assert!(VanishingPosition::new(&geometry, 5, &[]).is_err());
    }
}

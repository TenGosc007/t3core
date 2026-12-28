//! A position of ultimate-9x9: nine small boards of nine cells, where a move
//! decides the small board of the next one.
//!
//! A port of `src/ai/engines/ultimatePosition.ts`. A 3x3 board is a mask with
//! one bit per cell, so a line is found with a few bit operations.

use crate::board::Cell;
use crate::line_position::{Score, Side};

pub const CELLS: usize = 81;
const BOARDS: usize = 9;

/// One 3x3 board: bit `n` is the cell `n`.
type Mask = u16;
const FULL: Mask = 0b111_111_111;

const LINES: [Mask; 8] = [
    0b000_000_111,
    0b000_111_000,
    0b111_000_000,
    0b001_001_001,
    0b010_010_010,
    0b100_100_100,
    0b100_010_001,
    0b001_010_100,
];

/// Whether each mask holds a line, computed when the module is compiled.
const HAS_LINE: [bool; 512] = {
    let mut table = [false; 512];
    let mut mask = 0;
    while mask < table.len() {
        let mut line = 0;
        while line < LINES.len() {
            if mask as Mask & LINES[line] == LINES[line] {
                table[mask] = true;
            }
            line += 1;
        }
        mask += 1;
    }
    table
};

/// Value of a line of a small board by one player's symbols, without an opposing one.
const CELL_WEIGHTS: [Score; 4] = [0, 2, 10, 0];
/// Value of a line of small boards by the boards one player has won, while the
/// others can still be won.
const BOARD_WEIGHTS: [Score; 4] = [0, 50, 200, 0];
/// Value of choosing the small board freely.
const FREE_CHOICE: Score = 20;
/// Move ordering: the lines a move attacks and defends, and what it gives the opponent.
const ATTACK: [Score; 4] = [1, 4, 40, 0];
const DEFENSE: [Score; 4] = [1, 3, 20, 0];
const GIVES_FREE_CHOICE: Score = 15;
const GIVES_SMALL_WIN: Score = 12;

fn has_line(mask: Mask) -> bool {
    HAS_LINE[usize::from(mask)]
}

/// The numbers of the set bits, in ascending order.
fn bits(mut mask: Mask) -> impl Iterator<Item = usize> {
    std::iter::from_fn(move || {
        let bit = (mask != 0).then(|| mask.trailing_zeros() as usize)?;
        mask &= mask - 1;
        Some(bit)
    })
}

/// The small board of a cell, and the cell's position inside it.
fn split(cell: usize) -> (usize, usize) {
    (cell / 27 * 3 + cell % 9 / 3, cell / 9 % 3 * 3 + cell % 3)
}

/// The cell of the whole board at a position inside a small board.
fn join(board: usize, cell: usize) -> usize {
    (board / 3 * 3 + cell / 3) * 9 + board % 3 * 3 + cell % 3
}

/// The sum of `weights` over the lines through `through` without a symbol in
/// `theirs`, by the symbols in `own`.
fn sum_open_lines(own: Mask, theirs: Mask, weights: &[Score; 4], through: Mask) -> Score {
    LINES
        .iter()
        .filter(|&line| line & theirs == 0 && line & through != 0)
        .map(|line| weights[(line & own).count_ones() as usize])
        .sum()
}

/// The first cell that completes a line of `own`.
fn completing_cell(own: Mask, theirs: Mask) -> Option<usize> {
    bits(FULL & !(own | theirs)).find(|cell| has_line(own | 1 << cell))
}

/// The symbols of one player and the small boards won with them.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
struct Player {
    cells: [Mask; BOARDS],
    won: Mask,
}

/// What a move cannot restore by itself; keep it to take the move back.
#[derive(Clone, Copy)]
pub struct Previous(Option<usize>);

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct UltimatePosition {
    ai: Player,
    opponent: Player,
    /// Small boards that are won or full.
    closed: Mask,
    /// The small board the next move must go to; any open one without it.
    active: Option<usize>,
}

impl UltimatePosition {
    /// `last_move` is the cell of the latest move, needed once the board has a symbol.
    pub fn new(cells: &[Cell], last_move: Option<usize>) -> Result<UltimatePosition, String> {
        if cells.len() != CELLS {
            return Err(format!("expected {CELLS} cells, got {}", cells.len()));
        }
        let mut position = UltimatePosition {
            ai: Player::default(),
            opponent: Player::default(),
            closed: 0,
            active: None,
        };
        for (cell, value) in cells.iter().enumerate() {
            match value {
                Cell::Empty => continue,
                Cell::Ai => position.place(cell, Side::Ai),
                Cell::Opponent => position.place(cell, Side::Opponent),
            };
        }
        position.active = match last_move {
            Some(cell) if cell < CELLS => position.directed(split(cell).1),
            Some(cell) => return Err(format!("the last move {cell} is outside the board")),
            None if cells.iter().all(|cell| *cell == Cell::Empty) => None,
            None => return Err("a position with symbols needs its last move".to_string()),
        };
        Ok(position)
    }

    fn player(&self, side: Side) -> &Player {
        match side {
            Side::Ai => &self.ai,
            Side::Opponent => &self.opponent,
        }
    }

    fn player_mut(&mut self, side: Side) -> &mut Player {
        match side {
            Side::Ai => &mut self.ai,
            Side::Opponent => &mut self.opponent,
        }
    }

    fn directed(&self, board: usize) -> Option<usize> {
        (self.closed & 1 << board == 0).then_some(board)
    }

    fn occupied(&self, board: usize) -> Mask {
        self.ai.cells[board] | self.opponent.cells[board]
    }

    /// The small boards the next move may go to.
    fn in_play(&self) -> Mask {
        self.active.map_or(FULL & !self.closed, |board| 1 << board)
    }

    /// Places a symbol. Returns whether it wins the game and what `remove` needs.
    pub fn place(&mut self, cell: usize, side: Side) -> (bool, Previous) {
        let (board, target) = split(cell);
        let player = self.player_mut(side);
        player.cells[board] |= 1 << target;
        let closes = has_line(player.cells[board]);
        if closes {
            player.won |= 1 << board;
        }
        let won = has_line(player.won);
        if closes || self.occupied(board) == FULL {
            self.closed |= 1 << board;
        }
        let previous = Previous(self.active);
        self.active = self.directed(target);
        (won, previous)
    }

    /// Takes back the latest move.
    pub fn remove(&mut self, cell: usize, side: Side, previous: Previous) {
        let (board, target) = split(cell);
        // A small board accepts no moves once it is closed, so the move being
        // removed closed it, if anything did.
        let player = self.player_mut(side);
        player.cells[board] &= !(1 << target);
        player.won &= !(1 << board);
        self.closed &= !(1 << board);
        self.active = previous.0;
    }

    /// The small boards `side` has won or can still win.
    fn winnable(&self, side: Side) -> Mask {
        let theirs = &self.player(side.other()).cells;
        bits(FULL & !self.closed)
            .filter(|&board| has_line(FULL & !theirs[board]))
            .fold(self.player(side).won, |mask, board| mask | 1 << board)
    }

    /// Whether nobody can win three small boards in a line any more.
    pub fn is_drawn(&self) -> bool {
        !has_line(self.winnable(Side::Ai)) && !has_line(self.winnable(Side::Opponent))
    }

    /// Whether `side`, the player to move, can win the game with this move.
    pub fn can_win(&self, side: Side) -> bool {
        let player = self.player(side);
        if player.won.count_ones() < 2 {
            return false;
        }
        let theirs = &self.player(side.other()).cells;
        bits(self.in_play()).any(|board| {
            has_line(player.won | 1 << board)
                && completing_cell(player.cells[board], theirs[board]).is_some()
        })
    }

    /// Every legal move in ascending order.
    pub fn legal_moves(&self) -> Vec<usize> {
        if let Some(board) = self.active {
            let empty = FULL & !self.occupied(board);
            return bits(empty).map(|cell| join(board, cell)).collect();
        }
        (0..CELLS)
            .filter(|&cell| {
                let (board, target) = split(cell);
                self.closed & 1 << board == 0 && self.occupied(board) & 1 << target == 0
            })
            .collect()
    }

    /// Every legal move, the most promising for `side` first.
    pub fn ordered_moves(&self, side: Side) -> Vec<usize> {
        // An insertion sort keeps equal moves in ascending order. The general
        // sort of the standard library would make the module much larger.
        let mut moves: Vec<(Score, usize)> = Vec::with_capacity(CELLS);
        for cell in self.legal_moves() {
            let priority = self.priority(cell, side);
            let mut slot = moves.len();
            while slot > 0 && moves[slot - 1].0 < priority {
                slot -= 1;
            }
            moves.insert(slot, (priority, cell));
        }
        moves.into_iter().map(|(_, cell)| cell).collect()
    }

    /// How promising a legal move of `side` looks: its lines in the small board
    /// and where it sends the opponent.
    fn priority(&self, cell: usize, side: Side) -> Score {
        let (board, target) = split(cell);
        let bit: Mask = 1 << target;
        let own = &self.player(side).cells;
        let theirs = &self.player(side.other()).cells;
        let (mine, opposing) = (own[board], theirs[board]);
        let priority = sum_open_lines(mine, opposing, &ATTACK, bit)
            + sum_open_lines(opposing, mine, &DEFENSE, bit);
        let closes = target == board && (has_line(mine | bit) || mine | opposing | bit == FULL);
        if closes || self.closed & bit != 0 {
            return priority - GIVES_FREE_CHOICE;
        }
        let blocked = own[target] | if target == board { bit } else { 0 };
        match completing_cell(theirs[target], blocked) {
            Some(_) => priority - GIVES_SMALL_WIN,
            None => priority,
        }
    }

    /// The value of the lines of small boards that `side` can still win.
    fn value(&self, side: Side) -> Score {
        let player = self.player(side);
        let theirs = &self.player(side.other()).cells;
        let winnable = self.winnable(side);
        let mut value = 0;
        // How much each small board counts: it is part of up to four lines.
        let mut factors = [0; BOARDS];
        for line in LINES.iter().filter(|&line| line & winnable == *line) {
            let wins = (line & player.won).count_ones();
            value += BOARD_WEIGHTS[wins as usize];
            for board in bits(line & !player.won) {
                factors[board] += wins as Score + 1;
            }
        }
        for (board, factor) in factors.into_iter().enumerate() {
            if factor > 0 {
                value += factor
                    * sum_open_lines(player.cells[board], theirs[board], &CELL_WEIGHTS, FULL);
            }
        }
        value
    }

    /// The heuristic value for `side`, the player to move.
    pub fn score(&self, side: Side) -> Score {
        let free_choice = if self.active.is_none() {
            FREE_CHOICE
        } else {
            0
        };
        self.value(side) - self.value(side.other()) + free_choice
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A position from its moves; the opponent opens.
    fn play(moves: &[usize]) -> UltimatePosition {
        let mut position = UltimatePosition::new(&[Cell::Empty; CELLS], None).unwrap();
        for (ply, &cell) in moves.iter().enumerate() {
            assert!(
                position.legal_moves().contains(&cell),
                "illegal move {cell}"
            );
            let side = if ply % 2 == 0 {
                Side::Opponent
            } else {
                Side::Ai
            };
            position.place(cell, side);
        }
        position
    }

    #[test]
    fn the_first_move_goes_anywhere_and_directs_the_next() {
        assert_eq!(play(&[]).legal_moves().len(), CELLS);
        // The center of the top-left board points to the center board.
        assert_eq!(
            play(&[10]).legal_moves(),
            [30, 31, 32, 39, 40, 41, 48, 49, 50]
        );
    }

    #[test]
    fn a_closed_board_gives_a_free_choice() {
        // The opponent wins the top-left board with a move that points back to it.
        let position = play(&[1, 3, 9 + 1, 30, 18 + 1, 57]);
        assert_eq!(position.closed, 1);
        assert_eq!(position.active, None);
        assert_eq!(position.legal_moves().len(), 81 - 9 - 3);
    }

    #[test]
    fn remove_restores_the_position() {
        let mut position = play(&[1, 3, 10, 30, 19]);
        let before = position.clone();
        for cell in position.legal_moves() {
            let (_, previous) = position.place(cell, Side::Ai);
            position.remove(cell, Side::Ai, previous);
            assert_eq!(position, before);
        }
    }

    #[test]
    fn cells_and_boards_convert_both_ways() {
        for cell in 0..CELLS {
            let (board, inside) = split(cell);
            assert_eq!(join(board, inside), cell);
        }
    }

    #[test]
    fn rejects_malformed_positions() {
        assert!(UltimatePosition::new(&[Cell::Empty; 9], None).is_err());
        assert!(UltimatePosition::new(&[Cell::Ai; CELLS], None).is_err());
        assert!(UltimatePosition::new(&[Cell::Empty; CELLS], Some(CELLS)).is_err());
    }
}

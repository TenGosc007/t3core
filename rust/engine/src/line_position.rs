//! A position on an n-in-a-row board that is cheap to change and to score.
//!
//! A port of `src/ai/engines/linePosition.ts`. A *window* is a run of
//! `win_length` cells in any direction: a player wins by filling one. Instead of
//! reading the whole board after every move, [`LinePosition`] keeps the number of
//! symbols in every window and corrects only the windows through the changed
//! cell.

use crate::board::Cell;

pub type Score = i32;

/// The player a symbol belongs to.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Side {
    /// The side whose move is being chosen.
    Ai = 0,
    Opponent = 1,
}

impl Side {
    const BOTH: [Side; 2] = [Side::Ai, Side::Opponent];

    pub fn other(self) -> Side {
        match self {
            Side::Ai => Side::Opponent,
            Side::Opponent => Side::Ai,
        }
    }

    /// 1 for the AI and -1 for its opponent: turns a score from the AI's point
    /// of view into one from this side's, and back.
    pub fn sign(self) -> Score {
        match self {
            Side::Ai => 1,
            Side::Opponent => -1,
        }
    }

    fn cell(self) -> Cell {
        match self {
            Side::Ai => Cell::Ai,
            Side::Opponent => Cell::Opponent,
        }
    }
}

/// Size, windows and weights of a board, which never change during a search.
#[cfg_attr(test, derive(PartialEq))]
pub struct Geometry {
    rows: usize,
    columns: usize,
    win_length: usize,
    windows: Vec<Vec<usize>>,
    /// Indices of the windows through each cell.
    cell_windows: Vec<Vec<u16>>,
    /// The up to eight cells around each cell.
    neighbors: Vec<Vec<u8>>,
    /// Weight of an open window by the number of one player's symbols in it;
    /// grows tenfold per symbol.
    weights: Vec<Score>,
    /// A random number for each side's symbol on each cell; see `Totals::hash`.
    hashes: Vec<[u64; 2]>,
}

impl Geometry {
    /// Checks the size, because it comes from JavaScript. Moves are returned as
    /// `u8`, and longer lines would let the weights reach the score of a win.
    pub fn new(rows: usize, columns: usize, win_length: usize) -> Result<Geometry, String> {
        if !(2..=6).contains(&win_length)
            || rows < win_length
            || columns < win_length
            || rows * columns > 256
        {
            return Err(format!(
                "unsupported board: {rows}x{columns} with {win_length} in a row"
            ));
        }
        let windows = line_windows(rows, columns, win_length);
        let mut cell_windows = vec![Vec::new(); rows * columns];
        for (index, window) in windows.iter().enumerate() {
            for &cell in window {
                cell_windows[cell].push(index as u16);
            }
        }
        // 0, 1, 10, 100, ...
        let weights = std::iter::once(0)
            .chain((0..win_length as u32).map(|exponent| Score::pow(10, exponent)))
            .collect();
        Ok(Geometry {
            rows,
            columns,
            win_length,
            windows,
            cell_windows,
            weights,
            neighbors: neighbors(rows, columns),
            hashes: random_numbers(rows * columns),
        })
    }

    /// Number of cells.
    pub fn size(&self) -> usize {
        self.rows * self.columns
    }

    pub fn is_for(&self, rows: usize, columns: usize, win_length: usize) -> bool {
        (self.rows, self.columns, self.win_length) == (rows, columns, win_length)
    }
}

/// The up to eight cells around each cell.
fn neighbors(rows: usize, columns: usize) -> Vec<Vec<u8>> {
    let around = |center: usize, size: usize| center.saturating_sub(1)..(center + 2).min(size);
    (0..rows * columns)
        .map(|cell| {
            around(cell / columns, rows)
                .flat_map(|row| {
                    around(cell % columns, columns).map(move |column| row * columns + column)
                })
                .filter(|&neighbor| neighbor != cell)
                .map(|neighbor| neighbor as u8)
                .collect()
        })
        .collect()
}

/// The same pseudorandom numbers on every run (SplitMix64).
fn random_numbers(cells: usize) -> Vec<[u64; 2]> {
    let mut state: u64 = 0;
    let mut next = || {
        state = state.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut value = state;
        value = (value ^ (value >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        value = (value ^ (value >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        value ^ (value >> 31)
    };
    (0..cells).map(|_| [next(), next()]).collect()
}

/// Every run of `length` cells: rows, columns and both diagonals.
fn line_windows(rows: usize, columns: usize, length: usize) -> Vec<Vec<usize>> {
    const DIRECTIONS: [(usize, isize); 4] = [(0, 1), (1, 0), (1, 1), (1, -1)];
    let reach = length - 1;
    let mut windows = Vec::new();
    for (row_step, column_step) in DIRECTIONS {
        for row in 0..rows - row_step * reach {
            for column in 0..columns {
                let last = column.checked_add_signed(column_step * reach as isize);
                if last.is_none_or(|last| last >= columns) {
                    continue;
                }
                // Moving one step along the line adds this much to a cell index.
                let step = (row_step * columns).wrapping_add_signed(column_step);
                let first = row * columns + column;
                windows.push((0..length).map(|index| first + index * step).collect());
            }
        }
    }
    windows
}

/// What a search reads from a position instead of looking at every window.
///
/// The arrays with two elements are indexed by `Side`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Totals {
    stones: usize,
    /// Identifies the symbols on the board: the numbers of all of them combined
    /// with XOR, so the order in which they were placed does not matter.
    hash: u64,
    /// Sum of the window values from the AI's point of view.
    score: Score,
    /// Windows without a symbol of the other side.
    open: [i32; 2],
    /// Open windows one symbol short of a win.
    threats: [i32; 2],
}

/// A position that moves are placed on and removed from during a search.
#[cfg_attr(test, derive(Clone, PartialEq))]
pub struct LinePosition<'a> {
    geometry: &'a Geometry,
    cells: Vec<Cell>,
    /// Symbols next to each cell.
    nearby: Vec<u8>,
    /// Symbols of each side in every window.
    counts: Vec<[u8; 2]>,
    totals: Totals,
}

impl<'a> LinePosition<'a> {
    pub fn new(geometry: &'a Geometry, board: &[Cell]) -> Result<LinePosition<'a>, String> {
        let expected = geometry.size();
        if board.len() != expected {
            return Err(format!("expected {expected} cells, got {}", board.len()));
        }
        let mut position = LinePosition::empty(geometry);
        for (cell, value) in board.iter().enumerate() {
            match value {
                Cell::Empty => {}
                Cell::Ai => _ = position.place(cell, Side::Ai),
                Cell::Opponent => _ = position.place(cell, Side::Opponent),
            }
        }
        Ok(position)
    }

    /// The position without any symbols.
    pub fn empty(geometry: &'a Geometry) -> LinePosition<'a> {
        let windows = geometry.windows.len();
        LinePosition {
            geometry,
            cells: vec![Cell::Empty; geometry.size()],
            nearby: vec![0; geometry.size()],
            counts: vec![[0, 0]; windows],
            totals: Totals {
                stones: 0,
                hash: 0,
                score: 0,
                open: [windows as i32; 2],
                threats: [0, 0],
            },
        }
    }

    /// Whether the cell exists and has no symbol.
    pub fn is_free(&self, cell: usize) -> bool {
        self.cells.get(cell) == Some(&Cell::Empty)
    }

    pub fn score(&self) -> Score {
        self.totals.score
    }

    pub fn hash(&self) -> u64 {
        self.totals.hash
    }

    pub fn is_full(&self) -> bool {
        self.totals.stones == self.cells.len()
    }

    /// The totals to give back to [`remove`](Self::remove) after a move.
    pub fn totals(&self) -> Totals {
        self.totals
    }

    /// Places a symbol; returns whether it completes a window.
    pub fn place(&mut self, cell: usize, side: Side) -> bool {
        let Geometry {
            win_length,
            ref weights,
            ref cell_windows,
            ..
        } = *self.geometry;
        let (own, other) = (side as usize, side.other() as usize);
        let mut totals = self.totals;
        let mut gain = 0;
        let mut won = false;

        self.cells[cell] = side.cell();
        for &neighbor in &self.geometry.neighbors[cell] {
            self.nearby[usize::from(neighbor)] += 1;
        }
        totals.stones += 1;
        totals.hash ^= self.geometry.hashes[cell][own];
        for &window in &cell_windows[cell] {
            let counts = &mut self.counts[usize::from(window)];
            let before = usize::from(counts[own]);
            let blocked = usize::from(counts[other]);
            counts[own] += 1;
            if blocked == 0 {
                // The window is still this side's alone and one symbol fuller.
                gain += weights[before + 1] - weights[before];
                if before + 1 == win_length {
                    won = true;
                    totals.threats[own] -= 1;
                } else if before + 2 == win_length {
                    totals.threats[own] += 1;
                }
            }
            if before == 0 {
                // The first symbol of this side closes the window to the other one.
                gain += weights[blocked];
                totals.open[other] -= 1;
                if blocked + 1 == win_length {
                    totals.threats[other] -= 1;
                }
            }
        }
        totals.score += side.sign() * gain;
        self.totals = totals;
        won
    }

    /// Takes back a symbol. `before` are the totals from before it was placed,
    /// so only the windows have to be corrected.
    pub fn remove(&mut self, cell: usize, side: Side, before: Totals) {
        self.cells[cell] = Cell::Empty;
        for &neighbor in &self.geometry.neighbors[cell] {
            self.nearby[usize::from(neighbor)] -= 1;
        }
        for &window in &self.geometry.cell_windows[cell] {
            self.counts[usize::from(window)][side as usize] -= 1;
        }
        self.totals = before;
    }

    /// Takes a symbol off the board that is not the latest one, so the totals
    /// have to be worked out: the reverse of [`place`](Self::place).
    pub fn lift(&mut self, cell: usize, side: Side) {
        let Geometry {
            win_length,
            ref weights,
            ref cell_windows,
            ..
        } = *self.geometry;
        let (own, other) = (side as usize, side.other() as usize);
        let mut totals = self.totals;
        let mut loss = 0;

        self.cells[cell] = Cell::Empty;
        for &neighbor in &self.geometry.neighbors[cell] {
            self.nearby[usize::from(neighbor)] -= 1;
        }
        totals.stones -= 1;
        totals.hash ^= self.geometry.hashes[cell][own];
        for &window in &cell_windows[cell] {
            let counts = &mut self.counts[usize::from(window)];
            counts[own] -= 1;
            let after = usize::from(counts[own]);
            let blocked = usize::from(counts[other]);
            if blocked == 0 {
                loss += weights[after + 1] - weights[after];
                if after + 1 == win_length {
                    totals.threats[own] += 1;
                } else if after + 2 == win_length {
                    totals.threats[own] -= 1;
                }
            }
            if after == 0 {
                // Without a symbol of this side the window is open to the other one again.
                loss += weights[blocked];
                totals.open[other] += 1;
                if blocked + 1 == win_length {
                    totals.threats[other] += 1;
                }
            }
        }
        totals.score -= side.sign() * loss;
        self.totals = totals;
    }

    /// Puts a lifted symbol back when the totals are already the ones with it.
    pub fn put_back(&mut self, cell: usize, side: Side) {
        self.cells[cell] = side.cell();
        for &neighbor in &self.geometry.neighbors[cell] {
            self.nearby[usize::from(neighbor)] += 1;
        }
        for &window in &self.geometry.cell_windows[cell] {
            self.counts[usize::from(window)][side as usize] += 1;
        }
    }

    /// Whether nobody can complete a window any more.
    ///
    /// A window counts only while its empty cells fit its owner's remaining
    /// moves. With at least two moves per window cell left, any open window fits.
    pub fn is_drawn(&self, to_move: Side) -> bool {
        if self.totals.open == [0, 0] {
            return true;
        }
        let win_length = self.geometry.win_length;
        let empty = self.cells.len() - self.totals.stones;
        if empty >= 2 * win_length {
            return false;
        }
        let mut moves = [empty / 2; 2];
        moves[to_move as usize] = empty.div_ceil(2);
        !self.counts.iter().any(|counts| {
            Side::BOTH.into_iter().any(|side| {
                counts[side.other() as usize] == 0
                    && win_length - usize::from(counts[side as usize]) <= moves[side as usize]
            })
        })
    }

    /// Whether `side` has a window one symbol short of a win.
    pub fn has_threat(&self, side: Side) -> bool {
        self.totals.threats[side as usize] > 0
    }

    /// Whether the threats of `side` need at least two different cells, so one
    /// block cannot stop them.
    pub fn has_double_threat(&self, side: Side) -> bool {
        if self.totals.threats[side as usize] < 2 {
            return false;
        }
        let mut winning_cells = self.winning_cells(side);
        let first = winning_cells.next();
        winning_cells.any(|cell| Some(cell) != first)
    }

    /// A cell that completes a window of `side`, if there is one.
    pub fn winning_cell(&self, side: Side) -> Option<usize> {
        if !self.has_threat(side) {
            return None;
        }
        self.winning_cells(side).next()
    }

    /// The empty cell of every threat of `side`; a cell can appear twice.
    fn winning_cells(&self, side: Side) -> impl Iterator<Item = usize> {
        self.winning_cells_without(side, None)
    }

    /// Like `winning_cells`, but without the windows through the cell `gone`,
    /// whose symbol vanishes before the window could be completed.
    pub fn winning_cells_without(
        &self,
        side: Side,
        gone: Option<usize>,
    ) -> impl Iterator<Item = usize> {
        self.counts
            .iter()
            .zip(&self.geometry.windows)
            .filter(move |(counts, _)| {
                usize::from(counts[side as usize]) + 1 == self.geometry.win_length
                    && counts[side.other() as usize] == 0
            })
            .filter(move |(_, window)| gone.is_none_or(|gone| !window.contains(&gone)))
            .filter_map(|(_, window)| {
                let mut cells = window.iter().copied();
                cells.find(|&cell| self.cells[cell] == Cell::Empty)
            })
    }

    /// Whether taking the symbol of `side` off `cell` opens a window that the
    /// other side completes there, without the windows through `gone`.
    pub fn opens_window(&self, cell: usize, side: Side, gone: Option<usize>) -> bool {
        self.geometry.cell_windows[cell].iter().any(|&window| {
            let window = usize::from(window);
            let counts = self.counts[window];
            usize::from(counts[side.other() as usize]) + 1 == self.geometry.win_length
                && counts[side as usize] == 1
                && gone.is_none_or(|gone| !self.geometry.windows[window].contains(&gone))
        })
    }

    pub fn is_empty(&self) -> bool {
        self.totals.stones == 0
    }

    /// Empty cells within `radius` of a symbol, the most promising first. On an
    /// empty board, the center.
    pub fn candidates(&self, radius: usize) -> Vec<usize> {
        let Geometry { rows, columns, .. } = *self.geometry;
        if self.is_empty() {
            return vec![rows / 2 * columns + columns / 2];
        }
        self.empty_cells(|cell| self.has_neighbor(cell, radius))
    }

    /// Empty cells that `allow` accepts, the most promising first.
    pub fn empty_cells(&self, allow: impl Fn(usize) -> bool) -> Vec<usize> {
        let mut candidates: Vec<(Score, usize)> = Vec::with_capacity(self.cells.len());
        for cell in 0..self.cells.len() {
            if self.cells[cell] != Cell::Empty || !allow(cell) {
                continue;
            }
            // Insertion sort: fast for a few dozen cells, and the general sort of
            // the standard library would add 8 kB to the module. Equal
            // priorities keep the order of the cells.
            let priority = self.priority(cell);
            let mut index = candidates.len();
            candidates.push((priority, cell));
            while index > 0 && candidates[index - 1].0 < priority {
                candidates[index] = candidates[index - 1];
                index -= 1;
            }
            candidates[index] = (priority, cell);
        }
        candidates.into_iter().map(|(_, cell)| cell).collect()
    }

    /// The weight a symbol on `cell` would add to the windows it attacks and defends.
    fn priority(&self, cell: usize) -> Score {
        let weights = &self.geometry.weights;
        let mut priority = 0;
        for &window in &self.geometry.cell_windows[cell] {
            let [own, other] = self.counts[usize::from(window)].map(usize::from);
            if other == 0 {
                priority += weights[own + 1];
            }
            if own == 0 {
                priority += weights[other + 1];
            }
        }
        priority
    }

    /// Whether a symbol lies within `radius` cells of `cell`, in any direction.
    fn has_neighbor(&self, cell: usize, radius: usize) -> bool {
        if radius == 1 {
            return self.nearby[cell] > 0;
        }
        let Geometry { rows, columns, .. } = *self.geometry;
        let (row, column) = (cell / columns, cell % columns);
        let near = |center: usize, size: usize| {
            center.saturating_sub(radius)..(center + radius + 1).min(size)
        };
        near(row, rows).any(|row| {
            self.cells[row * columns..][near(column, columns)]
                .iter()
                .any(|&cell| cell != Cell::Empty)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::board::draw;

    fn five_by_five() -> Geometry {
        Geometry::new(5, 5, 4).unwrap()
    }

    #[test]
    fn counts_the_windows_of_every_board() {
        for (size, win_length, expected) in [(3, 3, 8), (5, 4, 28), (7, 5, 60), (15, 5, 572)] {
            let windows = line_windows(size, size, win_length);
            assert_eq!(windows.len(), expected);
            assert!(windows.iter().flatten().all(|&cell| cell < size * size));
        }
    }

    #[test]
    fn diagonals_do_not_wrap_around_the_edge() {
        let windows = line_windows(3, 3, 3);
        assert_eq!(windows[6..], [vec![0, 4, 8], vec![2, 4, 6]]);
    }

    #[test]
    fn removing_a_symbol_restores_every_total() {
        let geometry = five_by_five();
        let board = draw("XX... .O... ..X.. ....O .....");
        let mut position = LinePosition::new(&geometry, &board).unwrap();
        let state = |position: &LinePosition| {
            (
                position.cells.clone(),
                position.nearby.clone(),
                position.counts.clone(),
                position.totals,
            )
        };
        let before = state(&position);
        for cell in position.candidates(1) {
            for side in Side::BOTH {
                let totals = position.totals();
                position.place(cell, side);
                assert_ne!(state(&position), before);
                position.remove(cell, side, totals);
                assert_eq!(state(&position), before);
            }
        }
    }

    /// Counts the totals from the whole board, without the shortcuts of `place`.
    fn recount(position: &LinePosition) -> Totals {
        let mut totals = Totals {
            stones: 0,
            hash: 0,
            score: 0,
            open: [0, 0],
            threats: [0, 0],
        };
        let occupied = position.cells.iter().filter(|&&cell| cell != Cell::Empty);
        totals.stones = occupied.count();
        for (cell, hashes) in position.geometry.hashes.iter().enumerate() {
            for side in Side::BOTH {
                if position.cells[cell] == side.cell() {
                    totals.hash ^= hashes[side as usize];
                }
            }
        }
        for window in &position.geometry.windows {
            let count = |side: Side| {
                let cells = window.iter().map(|&cell| position.cells[cell]);
                cells.filter(|&cell| cell == side.cell()).count()
            };
            for side in Side::BOTH
                .into_iter()
                .filter(|side| count(side.other()) == 0)
            {
                totals.open[side as usize] += 1;
                totals.score += side.sign() * position.geometry.weights[count(side)];
                if count(side) + 1 == position.geometry.win_length {
                    totals.threats[side as usize] += 1;
                }
            }
        }
        totals
    }

    #[test]
    fn placing_keeps_the_totals_of_a_full_count() {
        let geometry = five_by_five();
        let mut position = LinePosition::new(&geometry, &[Cell::Empty; 25]).unwrap();
        // Seven has no common factor with 25, so this fills every cell once.
        for turn in 0..25 {
            position.place(turn * 7 % 25, Side::BOTH[turn % 2]);
            assert_eq!(position.totals, recount(&position), "after move {turn}");
        }
    }

    #[test]
    fn placing_reports_a_completed_window() {
        let geometry = five_by_five();
        let board = draw("XXX.. OOO.. ..... ..... .....");
        let mut position = LinePosition::new(&geometry, &board).unwrap();
        assert!(position.has_threat(Side::Ai) && position.has_threat(Side::Opponent));
        assert!(!position.place(4, Side::Ai));
        assert!(position.place(3, Side::Ai));
    }

    #[test]
    fn a_double_threat_needs_two_cells() {
        let geometry = five_by_five();
        let double_threat = |drawing: &str| {
            LinePosition::new(&geometry, &draw(drawing))
                .unwrap()
                .has_double_threat(Side::Ai)
        };
        // Cells 0 and 4 both win.
        assert!(double_threat(".XXX. ..... ..... ..... ....."));
        // The row and the column share the winning cell 0.
        assert!(!double_threat(".XXXO X.... X.... X.... O...."));
    }

    #[test]
    fn a_board_without_open_windows_is_drawn() {
        let geometry = Geometry::new(3, 3, 3).unwrap();
        let drawn = |drawing: &str| {
            LinePosition::new(&geometry, &draw(drawing))
                .unwrap()
                .is_drawn(Side::Ai)
        };
        assert!(drawn("XOX XOO OX."));
        assert!(!drawn("XX. OO. ..."));
        // The last column is open for the opponent, who has no move left.
        assert!(drawn("OXO XXO XO."));
    }

    #[test]
    fn candidates_start_with_the_most_valuable_cell() {
        let geometry = five_by_five();
        let candidates = |drawing: &str| {
            LinePosition::new(&geometry, &draw(drawing))
                .unwrap()
                .candidates(1)
        };
        assert_eq!(candidates("..... ..... ..... ..... ....."), [12]);
        assert_eq!(candidates("XXX.. ..... ..... ..... .....")[0], 3);
        // Only the neighbors of the corner.
        let mut corner = candidates("X.... ..... ..... ..... .....");
        corner.sort_unstable();
        assert_eq!(corner, [1, 5, 6]);
    }

    #[test]
    fn rejects_unsupported_boards() {
        for (rows, columns, win_length) in [(0, 0, 0), (3, 3, 4), (20, 20, 5), (9, 9, 7)] {
            assert!(Geometry::new(rows, columns, win_length).is_err());
        }
        assert!(LinePosition::new(&five_by_five(), &[Cell::Empty; 9]).is_err());
    }
}

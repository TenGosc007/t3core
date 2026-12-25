//! The board as JavaScript sends it, shared by every search.

/// One cell of the board.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cell {
    Empty,
    Ai,
    Opponent,
}

/// Reads cells from the numbers JavaScript sends: 0 empty, 1 AI, 2 opponent.
pub fn parse_cells(values: &[u8]) -> Result<Vec<Cell>, String> {
    values
        .iter()
        .map(|value| match value {
            0 => Ok(Cell::Empty),
            1 => Ok(Cell::Ai),
            2 => Ok(Cell::Opponent),
            other => Err(format!("unknown cell value {other}")),
        })
        .collect()
}

/// Reads a drawing such as `"XX. OO. ..."`: X is the AI, O its opponent.
#[cfg(test)]
pub fn draw(drawing: &str) -> Vec<Cell> {
    drawing
        .chars()
        .filter(|character| !character.is_whitespace())
        .map(|character| match character {
            'X' => Cell::Ai,
            'O' => Cell::Opponent,
            _ => Cell::Empty,
        })
        .collect()
}

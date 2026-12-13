/**
 * Lists every run of `length` consecutive cells on a row-major board: rows,
 * then columns, then down-right and down-left diagonals. Under the at-least
 * line rule a player wins exactly when one of these windows holds only their
 * symbol, because any longer run contains such a window.
 *
 * @param rows - Number of board rows.
 * @param columns - Number of board columns.
 * @param length - Cells per window: the variant's win length.
 * @returns Frozen windows of frozen zero-based cell indices.
 */
export function createLineWindows(rows: number, columns: number, length: number): readonly (readonly number[])[] {
  const directions = [[0, 1], [1, 0], [1, 1], [1, -1]] as const;
  const windows: (readonly number[])[] = [];
  for (const [rowStep, columnStep] of directions) {
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const lastRow = row + rowStep * (length - 1);
        const lastColumn = column + columnStep * (length - 1);
        if (lastRow >= rows || lastColumn < 0 || lastColumn >= columns) continue;
        windows.push(Object.freeze(Array.from({ length }, (_, step) =>
          (row + rowStep * step) * columns + column + columnStep * step)));
      }
    }
  }
  return Object.freeze(windows);
}

/**
 * Whether either player can still complete a window. A window stays winnable
 * for a player while it holds no opposing symbol and its empty cells do not
 * exceed that player's remaining moves. O moves first, so with `empty` cells
 * left the player to move has `ceil(empty / 2)` moves and the other `floor(empty / 2)`.
 * The check is sound: it never reports a lost chance that still exists.
 *
 * @param fields - Row-major board; empty cells hold numbers, occupied ones O or X.
 * @param windows - Windows from {@link createLineWindows} for the board's dimensions.
 */
export function hasWinnableWindow(
  fields: readonly (number | string)[],
  windows: readonly (readonly number[])[],
): boolean {
  const total = countSymbols(fields);
  const empty = fields.length - total.O - total.X;
  const oToMove = total.O === total.X;
  const remainingO = oToMove ? Math.ceil(empty / 2) : Math.floor(empty / 2);
  const remainingX = empty - remainingO;
  return windows.some((window) => {
    const own = countSymbols(window.map((index) => fields[index]));
    const open = window.length - own.O - own.X;
    return (own.X === 0 && open <= remainingO) || (own.O === 0 && open <= remainingX);
  });
}

/** Number of O and X symbols among `fields`. */
function countSymbols(fields: readonly unknown[]): { O: number; X: number } {
  let O = 0;
  let X = 0;
  for (const field of fields) {
    if (field === "O") O++;
    else if (field === "X") X++;
  }
  return { O, X };
}

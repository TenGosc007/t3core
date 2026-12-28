import { WINNING_COMBINATIONS_3X3 } from "./classic3x3";

/** Cells of the ultimate board: nine small boards of nine cells each. */
export const ULTIMATE_SIZE = 81;

/** The small board of a cell, from 0 to 8 in row-major order. */
export function smallBoardOf(cell: number): number {
  return Math.floor(cell / 27) * 3 + Math.floor((cell % 9) / 3);
}

/** The position of a cell inside its small board, which is also the small board it sends the opponent to. */
export function smallCellOf(cell: number): number {
  return (Math.floor(cell / 9) % 3) * 3 + cell % 3;
}

/** The nine cells of each small board, by their position inside it. Frozen. */
export const SMALL_BOARD_CELLS: readonly (readonly number[])[] = Object.freeze(
  Array.from({ length: 9 }, (_, board) => Object.freeze(Array.from({ length: 9 }, (__, cell) =>
    (Math.floor(board / 3) * 3 + Math.floor(cell / 3)) * 9 + (board % 3) * 3 + cell % 3))),
);

/** The eight lines of each small board as cells of the whole board; frozen because win results expose them. */
export const SMALL_BOARD_LINES: readonly (readonly (readonly number[])[])[] = Object.freeze(
  SMALL_BOARD_CELLS.map((cells) => Object.freeze(WINNING_COMBINATIONS_3X3.map((line) =>
    Object.freeze(cells.filter((_, index) => line.includes(index)))))),
);

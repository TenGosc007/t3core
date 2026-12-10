import { expect, test } from "vitest";

import { WINNING_COMBINATIONS_3X3 } from "@/strategies/variants/classic3x3";
import { getWinnerFromFields, getWinningLines } from "@/utils/getWinnerFromFields";

const EMPTY = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/** A board with `symbol` on every cell of `line` and labels elsewhere. */
function boardWith(line: readonly number[], symbol: "O" | "X") {
  return EMPTY.map((label, index) => (line.includes(index) ? symbol : label));
}

test("each of the eight lines wins for the symbol that fills it", () => {
  expect(WINNING_COMBINATIONS_3X3).toHaveLength(8);
  WINNING_COMBINATIONS_3X3.forEach((line, index) => {
    const symbol = index % 2 === 0 ? "X" : "O";
    expect(getWinnerFromFields(boardWith(line, symbol), WINNING_COMBINATIONS_3X3)).toBe(symbol);
  });
});

test("empty and mixed lines have no winner", () => {
  expect(getWinnerFromFields(EMPTY, WINNING_COMBINATIONS_3X3)).toBe(null);
  expect(getWinnerFromFields(["X", "O", "X", "X", "O", "O", "O", "X", "X"], WINNING_COMBINATIONS_3X3)).toBe(null);
});

test("a fork reports every completed line of the winner", () => {
  // X completes the top row and the left column with its move at 0.
  const fields = ["X", "X", "X", "X", "O", "O", "X", "O", 9];
  expect(getWinningLines(fields, WINNING_COMBINATIONS_3X3)).toEqual({
    winner: "X", lines: [[0, 1, 2], [0, 3, 6]],
  });
});

test("malformed combinations never throw: empty ones are skipped and out-of-range cells never match", () => {
  const fields = ["X", "X", "X", 4, 5, 6, 7, 8, 9];
  expect(getWinnerFromFields(fields, [[], [0, 1, 99]])).toBe(null);
  expect(getWinnerFromFields(fields, [[], [0, 1, 2]])).toBe("X");
});

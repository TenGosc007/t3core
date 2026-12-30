import type { VariantDescriptor } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { GameStatus } from "@/game/types/Game.types";
import type { GameStrategy } from "@/strategies/strategies.types";

import { VARIANT } from "@/game/constants";
import { getWinningLines } from "@/utils/getWinnerFromFields";
import { createLineWindows, hasWinnableWindow } from "@/utils/lineWindows";

const DRAW: Readonly<GameStatus> = Object.freeze({ status: "draw", reason: "position" });
const RUNNING: Readonly<GameStatus> = Object.freeze({ status: "running" });

/**
 * Immutable rules for a rectangular board where `winLength` or more matching
 * symbols in a row, column or diagonal win. Win results report every window
 * of the winner, so a run longer than `winLength` lists overlapping windows.
 * @param descriptor - Frozen metadata; `lineRule` must be at-least.
 */
function createNInRowStrategy(descriptor: VariantDescriptor): GameStrategy {
  if (descriptor.lineRule !== "at-least") throw new RangeError("Only the at-least line rule is implemented.");
  const size = descriptor.rows * descriptor.columns;
  const windows = createLineWindows(descriptor.rows, descriptor.columns, descriptor.winLength);

  function getStatus(fields: BoardSnapshot): Readonly<GameStatus> {
    const win = getWinningLines(fields, windows);
    if (win !== null) return Object.freeze({ status: "win", winner: win.winner, reason: "line", lines: Object.freeze(win.lines) });
    if (fields.every((field) => typeof field === "string")) return DRAW;
    if (descriptor.drawRule === "no-winnable-line" && !hasWinnableWindow(fields, windows)) return DRAW;
    return RUNNING;
  }

  return Object.freeze({
    descriptor,
    boardSize: size,
    getStatus,
    isLegalMove: (fields: BoardSnapshot, index: number) =>
      fields.length === size && Number.isInteger(index) && index >= 0 && index < size &&
      typeof fields[index] === "number" && getStatus(fields).status === "running",
    getLegalMoves: (fields: BoardSnapshot) => Object.freeze(
      fields.length === size && getStatus(fields).status === "running"
        ? fields.flatMap((field, index) => typeof field === "number" ? [index] : [])
        : [],
    ),
  });
}

/** Five-by-five board, four in a row wins; ends in a draw once no line can be completed. */
export const fourInRow5x5Strategy = createNInRowStrategy(Object.freeze({
  id: VARIANT.FOUR_IN_ROW_5X5, rows: 5, columns: 5, winLength: 4, lineRule: "at-least", drawRule: "no-winnable-line",
  smallBoards: null, markLimit: null,
}));

/** Seven-by-seven board, five in a row wins; ends in a draw once no line can be completed. */
export const fiveInRow7x7Strategy = createNInRowStrategy(Object.freeze({
  id: VARIANT.FIVE_IN_ROW_7X7, rows: 7, columns: 7, winLength: 5, lineRule: "at-least", drawRule: "no-winnable-line",
  smallBoards: null, markLimit: null,
}));

/**
 * Gomoku on the traditional 15x15 board: five in a row wins, and so does a
 * longer run (freestyle). Ends in a draw once no line can be completed.
 */
export const gomoku15x15Strategy = createNInRowStrategy(Object.freeze({
  id: VARIANT.GOMOKU_15X15, rows: 15, columns: 15, winLength: 5, lineRule: "at-least", drawRule: "no-winnable-line",
  smallBoards: null, markLimit: null,
}));

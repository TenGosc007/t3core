import type { BoardSnapshot } from "@/game/types/Board.types";
import type { GameStatus } from "@/game/types/Game.types";
import type { GameStrategy } from "@/strategies/strategies.types";

import { VARIANT } from "@/game/constants";
import { getWinningLines } from "@/utils/getWinnerFromFields";

/** Lines of a 3x3 board, shared with the classic search and the small boards of Ultimate; frozen because win results expose them. */
export const WINNING_COMBINATIONS_3X3: readonly (readonly number[])[] = Object.freeze([
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
].map((line) => Object.freeze(line)));

const descriptor = Object.freeze({
  id: VARIANT.CLASSIC_3X3, rows: 3, columns: 3, winLength: 3, lineRule: "at-least" as const, drawRule: "full-board" as const,
  smallBoards: null, markLimit: null,
});

const DRAW: Readonly<GameStatus> = Object.freeze({ status: "draw", reason: "position" });
const RUNNING: Readonly<GameStatus> = Object.freeze({ status: "running" });

function getStatus(fields: BoardSnapshot): Readonly<GameStatus> {
  const win = getWinningLines(fields, WINNING_COMBINATIONS_3X3);
  if (win !== null) return Object.freeze({ status: "win", winner: win.winner, reason: "line", lines: Object.freeze(win.lines) });
  return fields.every((field) => typeof field === "string") ? DRAW : RUNNING;
}

function isLegalMove(fields: BoardSnapshot, index: number): boolean {
  return fields.length === 9 && Number.isInteger(index) && index >= 0 &&
    index < 9 && typeof fields[index] === "number" &&
    getStatus(fields).status === "running";
}

/** Immutable rule implementation: no session state, AI configuration or UI. */
export const classic3x3Strategy: GameStrategy = Object.freeze({
  descriptor,
  boardSize: 9,
  getStatus,
  isLegalMove,
  getLegalMoves: (fields: BoardSnapshot) => Object.freeze(
    fields.length === 9 && getStatus(fields).status === "running"
      ? fields.flatMap((field, index) => typeof field === "number" ? [index] : [])
      : [],
  ),
});

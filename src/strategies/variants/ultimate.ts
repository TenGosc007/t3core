import type { GameMove, PlayerSymbol, SmallBoardResult, UltimateState } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { GameStatus } from "@/game/types/Game.types";
import type { CellRefusal, GameStrategy } from "@/strategies/strategies.types";

import { VARIANT } from "@/game/constants";
import { getWinnerFromFields, getWinningLines } from "@/utils/getWinnerFromFields";

import { WINNING_COMBINATIONS_3X3 } from "./classic3x3";
import { SMALL_BOARD_CELLS, SMALL_BOARD_LINES, smallBoardOf, smallCellOf, ULTIMATE_SIZE } from "./ultimateBoard";

const DRAW: Readonly<GameStatus> = Object.freeze({ status: "draw", reason: "position" });
const RUNNING: Readonly<GameStatus> = Object.freeze({ status: "running" });
const NO_MOVES: readonly number[] = Object.freeze([]);

const descriptor = Object.freeze({
  id: VARIANT.ULTIMATE_9X9, rows: 9, columns: 9, winLength: 3,
  lineRule: "at-least" as const, drawRule: "no-winnable-line" as const,
  smallBoards: Object.freeze({ rows: 3, columns: 3 }), markLimit: null,
});

/** The winner of a small board, a draw once it is full, or null while it is open. */
function smallBoardResult(fields: BoardSnapshot, board: number): SmallBoardResult {
  const winner = getWinnerFromFields(fields, SMALL_BOARD_LINES[board] ?? []);
  if (winner !== null) return winner;
  return SMALL_BOARD_CELLS[board]?.every((cell) => typeof fields[cell] === "string") === true ? "draw" : null;
}

function smallBoardResults(fields: BoardSnapshot): readonly SmallBoardResult[] {
  return SMALL_BOARD_CELLS.map((_, board) => smallBoardResult(fields, board));
}

/** Whether `player` has won a small board or can still complete one of its lines. */
function isWinnable(fields: BoardSnapshot, board: number, result: SmallBoardResult, player: PlayerSymbol): boolean {
  if (result !== null) return result === player;
  return SMALL_BOARD_LINES[board]?.some((line) =>
    line.every((cell) => typeof fields[cell] === "number" || fields[cell] === player)) === true;
}

/** Whether either player can still win three small boards in a line. */
function hasWinnableLine(fields: BoardSnapshot, results: readonly SmallBoardResult[]): boolean {
  return (["O", "X"] as const).some((player) => {
    const winnable = results.map((result, board) => isWinnable(fields, board, result, player));
    return WINNING_COMBINATIONS_3X3.some((line) => line.every((board) => winnable[board] === true));
  });
}

function evaluate(fields: BoardSnapshot, results: readonly SmallBoardResult[]): Readonly<GameStatus> {
  // The large board in the format of a small one: a label until a player wins the small board.
  const large = results.map((result, board) => result === null || result === "draw" ? board + 1 : result);
  const win = getWinningLines(large, WINNING_COMBINATIONS_3X3);
  if (win !== null) {
    const boards = new Set(win.lines.flat());
    const lines = [...boards].flatMap((board) => getWinningLines(fields, SMALL_BOARD_LINES[board] ?? [])?.lines ?? []);
    return Object.freeze({ status: "win", winner: win.winner, reason: "line", lines: Object.freeze(lines) });
  }
  return hasWinnableLine(fields, results) ? RUNNING : DRAW;
}

/**
 * The last move decides where the next one goes, so a position with symbols is
 * incomplete without it. Reporting that beats returning moves that are illegal.
 */
export function requireLastMove(fields: BoardSnapshot, lastMove: GameMove | null | undefined): GameMove | null {
  if (lastMove) return lastMove;
  if (fields.some((field) => typeof field === "string")) {
    throw new TypeError("The rules of " + VARIANT.ULTIMATE_9X9 + " need the last move of a position with symbols.");
  }
  return null;
}

/** The small board the last move points to, or null when it is closed or no move was made. */
function directedBoard(results: readonly SmallBoardResult[], lastMove: GameMove | null): number | null {
  if (lastMove === null) return null;
  const board = smallCellOf(lastMove.position);
  return results[board] === null ? board : null;
}

/** A directed player learns about the wrong board first, also when the chosen one is closed. */
function cellRefusal(results: readonly SmallBoardResult[], cell: number, lastMove: GameMove | null): CellRefusal | null {
  const board = smallBoardOf(cell);
  if ((directedBoard(results, lastMove) ?? board) !== board) return "wrong_small_board";
  return results[board] === null ? null : "small_board_closed";
}

/**
 * Ultimate Tic Tac Toe. The position of a move inside its small board names the
 * small board the opponent must play in; when that board is won or full, the
 * opponent may play in any open one. Three small boards in a line win. The
 * game is drawn as soon as neither player can still win such a line.
 */
export const ultimateStrategy: GameStrategy = Object.freeze({
  descriptor,
  boardSize: ULTIMATE_SIZE,
  getStatus: (fields: BoardSnapshot) => evaluate(fields, smallBoardResults(fields)),
  isLegalMove: (fields: BoardSnapshot, index: number, _player: PlayerSymbol, lastMove?: GameMove | null) => {
    if (fields.length !== ULTIMATE_SIZE || typeof fields[index] !== "number") return false;
    const previous = requireLastMove(fields, lastMove);
    const results = smallBoardResults(fields);
    return cellRefusal(results, index, previous) === null && evaluate(fields, results).status === "running";
  },
  getLegalMoves: (fields: BoardSnapshot, _player: PlayerSymbol, lastMove?: GameMove | null) => {
    if (fields.length !== ULTIMATE_SIZE) return NO_MOVES;
    const previous = requireLastMove(fields, lastMove);
    const results = smallBoardResults(fields);
    if (evaluate(fields, results).status !== "running") return NO_MOVES;
    return Object.freeze(fields.flatMap((field, cell) =>
      typeof field === "number" && cellRefusal(results, cell, previous) === null ? [cell] : []));
  },
  getCellRefusal: (fields: BoardSnapshot, index: number, lastMove: GameMove | null) =>
    cellRefusal(smallBoardResults(fields), index, lastMove),
  getUltimateState: (fields: BoardSnapshot, lastMove: GameMove | null): UltimateState => {
    const results = smallBoardResults(fields);
    return Object.freeze({
      activeBoard: evaluate(fields, results).status === "running" ? directedBoard(results, lastMove) : null,
      boards: Object.freeze(results),
    });
  },
});

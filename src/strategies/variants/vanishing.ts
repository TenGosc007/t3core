import type { GameMove, PlayerSymbol, VanishingState, VariantDescriptor, VariantId } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { GameStatus } from "@/game/types/Game.types";
import type { GameStrategy } from "@/strategies/strategies.types";

import { VARIANT } from "@/game/constants";
import { getWinningLines } from "@/utils/getWinnerFromFields";
import { createLineWindows } from "@/utils/lineWindows";

const DRAW: Readonly<GameStatus> = Object.freeze({ status: "draw", reason: "position" });
const RUNNING: Readonly<GameStatus> = Object.freeze({ status: "running" });
/** How many times a position occurs before the game is drawn. */
const REPETITIONS = 3;

/**
 * The cell of the symbol that `player`'s next move removes: the oldest one once
 * the player has `limit` symbols on the board, otherwise null.
 */
function oldestSymbol(moves: readonly GameMove[], player: PlayerSymbol, limit: number): number | null {
  let own = 0;
  for (let index = moves.length - 1; index >= 0; index--) {
    const move = moves[index];
    if (move?.player === player && ++own === limit) return move.position;
  }
  return null;
}

/**
 * Whether the last move produced a position for the third time: the same cells
 * in the same order of age, with the same player to move. The players
 * alternate, so once both have `limit` symbols, the last `2 * limit` moves are
 * that position, and an earlier one matches when its last moves are the same.
 */
function isRepeated(moves: readonly GameMove[], limit: number): boolean {
  const span = 2 * limit;
  let occurrences = 1;
  for (let end = moves.length - 2; end >= span; end -= 2) {
    let back = 1;
    while (back <= span && moves[end - back]?.position === moves[moves.length - back]?.position) back++;
    if (back > span && ++occurrences === REPETITIONS) return true;
  }
  return false;
}

/**
 * Rules of an n-in-a-row board where a player keeps at most `limit` symbols:
 * the next one removes the player's oldest in the same move, before the win is
 * checked. A symbol takes an empty cell, so never the one of the symbol that is
 * about to vanish. The board never fills up; a repeated position ends in a draw.
 */
function createVanishingStrategy(id: VariantId, size: number, winLength: number, limit: number): GameStrategy {
  const descriptor: VariantDescriptor = Object.freeze({
    id, rows: size, columns: size, winLength, lineRule: "at-least", drawRule: "repetition", smallBoards: null,
    markLimit: limit,
  });
  const boardSize = size * size;
  const windows = createLineWindows(size, size, winLength);

  function getStatus(fields: BoardSnapshot, moves: readonly GameMove[] = []): Readonly<GameStatus> {
    const win = getWinningLines(fields, windows);
    if (win !== null) return Object.freeze({ status: "win", winner: win.winner, reason: "line", lines: Object.freeze(win.lines) });
    return isRepeated(moves, limit) ? DRAW : RUNNING;
  }

  return Object.freeze({
    descriptor,
    boardSize,
    getStatus,
    isLegalMove: (fields: BoardSnapshot, index: number) =>
      fields.length === boardSize && typeof fields[index] === "number" && getStatus(fields).status === "running",
    getLegalMoves: (fields: BoardSnapshot) => Object.freeze(
      fields.length === boardSize && getStatus(fields).status === "running"
        ? fields.flatMap((field, index) => typeof field === "number" ? [index] : [])
        : [],
    ),
    getVanishing: (moves: readonly GameMove[]): VanishingState => Object.freeze({
      O: oldestSymbol(moves, "O", limit), X: oldestSymbol(moves, "X", limit),
    }),
  });
}

/** Three in a row on 3x3 with at most three symbols per player. */
export const vanishing3x3Strategy = createVanishingStrategy(VARIANT.VANISHING_3X3, 3, 3, 3);

/** Four in a row on 5x5 with at most five symbols per player. */
export const vanishing5x5Strategy = createVanishingStrategy(VARIANT.VANISHING_5X5, 5, 4, 5);

/** Five in a row on 7x7 with at most eight symbols per player. */
export const vanishing7x7Strategy = createVanishingStrategy(VARIANT.VANISHING_7X7, 7, 5, 8);

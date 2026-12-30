/** A serializable summary of a finished game, computed from its snapshot. */
import type { AIPlayerSummary, GameSettings, SessionMode, SessionSnapshot } from "./state/types";
import type { DrawReason, FinishedGameStatus, PlayerSymbol, VariantId, WinReason } from "@/game/contracts";

import { isVariantId } from "@/game/constants";

/** One player's share of a finished game. */
export type PlayerSummary = {
  /** Moves the player made. */
  readonly moves: number;
  /**
   * Zero-based cells the player occupies at the end, in ascending order; fewer
   * than the moves where symbols vanish. snapshot.moves keeps the move order.
   */
  readonly cells: readonly number[];
  /** Occupied cells divided by all cells of the board, from 0 to 1. */
  readonly boardShare: number;
  /**
   * Small boards of ultimate-9x9 the player won, numbered from 0 to 8 in
   * ascending order; null for every other variant. summarizeGame() always sets
   * it; it is optional because summaries stored by t3core 4.0 do not have it.
   */
  readonly smallBoardsWon?: readonly number[] | null;
  /** Total time of the player's moves in milliseconds with the timing option, otherwise null. */
  readonly timeMs: number | null;
  /** The player's AI configuration, or null for a human. */
  readonly ai: AIPlayerSummary | null;
};

/**
 * Summary of a finished game for result screens, AI-vs-AI analysis and
 * rankings. Frozen plain data: JSON.stringify(summary) gives its JSON form.
 * Ratios and times are not rounded.
 */
export type GameSummary = {
  /** Version of this shape; it changes when fields change incompatibly. */
  readonly schemaVersion: 2;
  readonly mode: SessionMode;
  readonly variant: VariantId;
  /** The game's undo, pause and timing options, e.g. to accept only games without undo in a ranking. */
  readonly settings: GameSettings;
  /** A win of one player or a draw. */
  readonly result: "win" | "draw";
  /** The winning symbol, or null for a draw. */
  readonly winner: PlayerSymbol | null;
  /** What decided a win, a completed line or the reason of a forfeit, or a draw, the position or an agreement. */
  readonly endReason: WinReason | DrawReason;
  /** The human's symbol in singleplayer, otherwise null. */
  readonly humanSymbol: PlayerSymbol | null;
  /** The symbol played on this device in a remote game, otherwise null. */
  readonly localSymbol: PlayerSymbol | null;
  /** The result for the human in singleplayer or the local player in a remote game, otherwise null. */
  readonly outcome: "win" | "loss" | "draw" | null;
  /** Every line the final move completed, as zero-based cells; empty for a draw or a forfeit. */
  readonly winningLines: readonly (readonly number[])[];
  /** Moves of both players. */
  readonly totalMoves: number;
  /** Moves the winner made to complete a line, or null for a draw or a forfeit. */
  readonly movesToWin: number | null;
  /** Wall-clock game time in milliseconds with the timing option, otherwise null. */
  readonly gameTimeMs: number | null;
  readonly players: { readonly O: PlayerSummary; readonly X: PlayerSummary };
  readonly board: {
    readonly rows: number;
    readonly columns: number;
    readonly totalCells: number;
    readonly occupiedCells: number;
    /** Cells still empty, also after a draw that ends the game before the board is full. */
    readonly emptyCells: number;
    /** Occupied cells divided by all cells, from 0 to 1. */
    readonly fillRatio: number;
  };
};

const NO_LINES: readonly (readonly number[])[] = Object.freeze([]);

/** The small boards `symbol` won, or null without small boards, as in snapshots stored before 4.0. */
function wonSmallBoards({ ultimate }: Partial<Pick<SessionSnapshot, "ultimate">>, symbol: PlayerSymbol): readonly number[] | null {
  if (!ultimate) return null;
  return Object.freeze(ultimate.boards.flatMap((result, board) => result === symbol ? [board] : []));
}

/** One player's moves, cells, share of the board, time and AI configuration. */
function summarizePlayer(snapshot: SessionSnapshot, symbol: PlayerSymbol, totalCells: number): PlayerSummary {
  const cells = snapshot.board.flatMap((field, cell) => field === symbol ? [cell] : []);
  return Object.freeze({
    moves: snapshot.moves.filter((move) => move.player === symbol).length,
    cells: Object.freeze(cells),
    boardShare: cells.length / totalCells,
    smallBoardsWon: wonSmallBoards(snapshot, symbol),
    timeMs: snapshot.timing === null ? null : snapshot.timing.playerTimeMs[symbol],
    ai: snapshot.players[symbol],
  });
}

/** The reason of the result; snapshots stored before 5.0 have none, because only the position could end a game. */
function endReasonOf(status: FinishedGameStatus): WinReason | DrawReason {
  const { reason }: { readonly reason?: WinReason | DrawReason } = status;
  return reason ?? (status.status === "win" ? "line" : "position");
}

/** The result for the player of this device; null when both or neither play here. */
function outcomeFor(ownSymbol: PlayerSymbol | null, winner: PlayerSymbol | null): GameSummary["outcome"] {
  if (ownSymbol === null) return null;
  if (winner === null) return "draw";
  return winner === ownSymbol ? "win" : "loss";
}

/**
 * Summarizes a finished game: the result, the moves and cells of each player,
 * the AI configurations and, with the timing option, the measured times.
 * Pass any snapshot; it reads nothing else, so it also works for a stored or
 * disposed snapshot that still holds a result.
 * @returns The summary, or null while the position is still running, for
 * example after undo() reopens a finished game.
 * @example
 * game.on('finished', () => {
 *   const summary = summarizeGame(game.getSnapshot());
 *   if (summary) showResults(summary);
 * });
 */
export function summarizeGame(snapshot: SessionSnapshot): GameSummary | null {
  const { gameStatus, variant, timing } = snapshot;
  if (gameStatus.status === "running") return null;
  if (!isVariantId(variant.id)) throw new RangeError("Unknown variant in snapshot: " + variant.id);

  const totalCells = variant.rows * variant.columns;
  const winner = gameStatus.status === "win" ? gameStatus.winner : null;
  const endReason = endReasonOf(gameStatus);
  // Snapshots stored before 5.0 have no local symbol.
  const { localSymbol = null }: { readonly localSymbol?: PlayerSymbol | null } = snapshot;
  const players = Object.freeze({
    O: summarizePlayer(snapshot, "O", totalCells),
    X: summarizePlayer(snapshot, "X", totalCells),
  });
  const occupiedCells = players.O.cells.length + players.X.cells.length;
  return Object.freeze({
    schemaVersion: 2,
    mode: snapshot.mode,
    variant: variant.id,
    settings: snapshot.settings,
    result: gameStatus.status,
    winner,
    endReason,
    humanSymbol: snapshot.humanSymbol,
    localSymbol,
    outcome: outcomeFor(snapshot.humanSymbol ?? localSymbol, winner),
    // The rules return frozen lines; the summary can share them.
    winningLines: gameStatus.status === "win" ? gameStatus.lines : NO_LINES,
    totalMoves: snapshot.moves.length,
    movesToWin: winner === null || endReason !== "line" ? null : players[winner].moves,
    gameTimeMs: timing === null ? null : timing.gameTimeMs,
    players,
    board: Object.freeze({
      rows: variant.rows,
      columns: variant.columns,
      totalCells,
      occupiedCells,
      emptyCells: totalCells - occupiedCells,
      fillRatio: occupiedCells / totalCells,
    }),
  });
}

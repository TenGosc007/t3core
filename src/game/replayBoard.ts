/** Rebuilds a position from its moves, for history previews and saved games. */
import type {
  BoardField, BoardSnapshot, GameMove, GameStatus, PlayerSymbol, UltimateState, VanishingState, VariantDescriptor,
  VariantId,
} from "./contracts";
import type { GameStrategy } from "@/strategies/strategies.types";

import { resolveGameStrategy } from "@/strategies/strategies";

import { isPlayerSymbol, isVariantId, otherSymbol, PLAYER_SYMBOLS } from "./constants";
import { readVanishing } from "./vanishingState";

/** An earlier position of a game, with the fields and meaning they have in a snapshot. */
export type ReplayedPosition = {
  /** Frozen row-major position; numeric labels are empty and O/X are occupied. */
  readonly board: BoardSnapshot;
  /** The player to move. After a win or draw, the player who would move next. */
  readonly currentPlayer: PlayerSymbol;
  /** Whether the position is running, won, with its winning lines, or drawn. */
  readonly gameStatus: GameStatus;
  /** Small boards of ultimate-9x9: the one to play in and the result of each. Null for every other variant. */
  readonly ultimate: UltimateState | null;
  /** The cell of each player's symbol that their next move removes. Null for a variant without a markLimit. */
  readonly vanishing: VanishingState | null;
};

/**
 * Builds the board that a list of moves produces, in the same format as
 * `snapshot.board`: an empty cell holds its one-based label, an occupied cell
 * the player's symbol. Pass `snapshot.moves.slice(0, n)` for the position
 * after `n` moves, such as an entry of `snapshot.undoTargets`. For the small
 * boards or the symbols that vanish next, use {@link replayPosition}.
 *
 * The moves must form a legal game from an empty board: O opens, players
 * alternate, each move takes an empty cell and none follows a win or draw. On
 * ultimate-9x9 each move must also be in a small board the previous one allows.
 * On the vanishing variants a move also removes the player's oldest symbol.
 * @param variant - The variant the moves were played on: `snapshot.variant`, or a
 *   variant ID such as one stored with a saved game. A descriptor's `id` selects the rules.
 * @param moves - `{ player, position }` moves, oldest first, with zero-based positions.
 * @returns A new frozen row-major board.
 * @throws {RangeError} For an unknown variant or a move that breaks the rules.
 * @throws {TypeError} When `moves` is not an array of `{ player, position }` objects.
 * @example
 * const { moves, undoTargets, variant } = game.getSnapshot();
 * const previews = undoTargets.map((n) => replayBoard(variant, moves.slice(0, n)));
 */
export function replayBoard(variant: VariantId | VariantDescriptor, moves: readonly GameMove[]): BoardSnapshot {
  return replay(variant, moves).board;
}

/**
 * Rebuilds the position that a list of moves produces, with everything a
 * preview needs to draw it like the live game: the board, the player to move,
 * the result, the small boards of ultimate-9x9 and the symbols that vanish
 * next. Takes the same arguments as {@link replayBoard} and accepts the same moves.
 * @param variant - The variant the moves were played on: `snapshot.variant`, or a variant ID.
 * @param moves - `{ player, position }` moves, oldest first, with zero-based positions.
 * @returns A new frozen position; its fields equal those of the snapshot after the same moves,
 *   except that a forfeit or agreed draw is not a move: such a game replays as running.
 * @throws {RangeError} For an unknown variant or a move that breaks the rules.
 * @throws {TypeError} When `moves` is not an array of `{ player, position }` objects.
 * @example
 * const { moves, variant } = game.getSnapshot();
 * const { board, ultimate } = replayPosition(variant, moves.slice(0, 10));
 */
export function replayPosition(
  variant: VariantId | VariantDescriptor, moves: readonly GameMove[],
): ReplayedPosition {
  const { rules, board, played, currentPlayer } = replay(variant, moves);
  const gameStatus = rules.getStatus(board, played);
  return Object.freeze({
    board,
    currentPlayer,
    gameStatus,
    ultimate: rules.getUltimateState?.(board, played[played.length - 1] ?? null) ?? null,
    vanishing: readVanishing(rules, gameStatus, played),
  });
}

/**
 * Checks a list of moves from outside the library like {@link replayBoard}.
 * @returns The moves as new `{ player, position }` objects.
 * @throws {RangeError} For a move that breaks the rules.
 * @throws {TypeError} When `moves` is not an array of `{ player, position }` objects.
 */
export function checkMoves(variant: VariantId | VariantDescriptor, moves: readonly GameMove[]): readonly GameMove[] {
  return replay(variant, moves).played;
}

type Replay = {
  readonly rules: GameStrategy;
  readonly board: BoardSnapshot;
  readonly played: readonly GameMove[];
  readonly currentPlayer: PlayerSymbol;
};

/** Checks and applies the moves; the board is frozen. */
function replay(variant: VariantId | VariantDescriptor, moves: readonly GameMove[]): Replay {
  const id: unknown = typeof variant === "object" && variant !== null ? variant.id : variant;
  if (!isVariantId(id)) throw new RangeError("Unsupported game variant: " + String(id));
  if (!Array.isArray(moves)) throw new TypeError("moves must be an array of { player, position } moves.");
  const rules = resolveGameStrategy({ variant: id });
  const board: BoardField[] = Array.from({ length: rules.boardSize }, (_, index) => index + 1);
  let player: PlayerSymbol = PLAYER_SYMBOLS[0];
  let previous: GameMove | null = null;
  const played: GameMove[] = [];
  const last = moves.length - 1;
  for (const [index, move] of moves.entries()) {
    const position = placement(readMove(move, index), index, player, board);
    // A win or draw is final: placing symbols never removes a completed line
    // or reopens a blocked one. If the position before the last move is still
    // running, so was every earlier one, so one status check covers the list,
    // unless symbols vanish: then a later move can break up a completed line.
    if ((index === last || rules.getVanishing) && rules.getStatus(board, played).status !== "running") {
      throw new RangeError("Move " + index + " follows the end of the game.");
    }
    if (rules.isCellInPlay?.(board, position, previous) === false) {
      throw new RangeError("Move " + index + " is not in a small board open to it: " + position + ".");
    }
    const oldest = rules.getVanishing?.(played)[player] ?? null;
    if (oldest !== null) board[oldest] = oldest + 1;
    board[position] = player;
    previous = { player, position };
    played.push(previous);
    player = otherSymbol(player);
  }
  return { rules, board: Object.freeze(board), played, currentPlayer: player };
}

/** Checks that the move at `index` is a `{ player, position }` object with a symbol and an integer cell. */
function readMove(move: unknown, index: number): GameMove {
  if (typeof move !== "object" || move === null) {
    throw new TypeError("Move " + index + " must be a { player, position } object.");
  }
  const player = "player" in move ? move.player : undefined;
  if (!isPlayerSymbol(player)) throw new TypeError("Move " + index + " has an invalid player.");
  const position = "position" in move ? move.position : undefined;
  if (typeof position !== "number" || !Number.isInteger(position)) {
    throw new TypeError("Move " + index + " has a non-integer position.");
  }
  return { player, position };
}

/** Checks the move against the turn and the board so far; returns its cell. */
function placement(move: GameMove, index: number, turn: PlayerSymbol, board: readonly BoardField[]): number {
  const { player, position } = move;
  if (player !== turn) throw new RangeError("Move " + index + " must be played by " + turn + ".");
  if (position < 0 || position >= board.length) {
    throw new RangeError("Move " + index + " is outside the board: " + position + ".");
  }
  if (typeof board[position] !== "number") {
    throw new RangeError("Move " + index + " takes an occupied cell: " + position + ".");
  }
  return position;
}

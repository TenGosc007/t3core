import type { ForfeitReason, GameMove, GameStatus, UltimateState, VanishingState, VariantDescriptor, VariantId } from "../contracts";
import type { BoardSnapshot } from "./Board.types";
import type { PlayerSymbol } from "./Symbol.types";
import type { GameRules } from "@/strategies/strategies.types";

export type { GameStatus } from "../contracts";

/** Options for creating a new `Game` instance. */
export type GameOptions = {
  /** Predefined game variant; defaults to classic-3x3. */
  variant?: VariantId;
};

/** Status returned by `Game.savePlayerMove`. */
export const PlayerMoveStatus = {
  SUCCESS: "success",
  ALREADY_SELECTED: "already_selected",
  GAME_NOT_RUNNING: "game_not_running",
  INVALID_INDEX: "invalid_index",
  WRONG_SMALL_BOARD: "wrong_small_board",
  SMALL_BOARD_CLOSED: "small_board_closed",
} as const;
export type PlayerMoveStatus =
  (typeof PlayerMoveStatus)[keyof typeof PlayerMoveStatus];

/** Status returned by `Game.backToMove`. */
export const BackToMoveStatus = {
  SUCCESS: "success",
  INVALID_HISTORY_INDEX: "invalid_history_index",
} as const;
export type BackToMoveStatus =
  (typeof BackToMoveStatus)[keyof typeof BackToMoveStatus];

/** Game events emitted by the `Game` instance. */
export const GameEvent = {
  /** Emitted after every state-changing action: `savePlayerMove`, `forfeit`, `agreeDraw`, `backToMove`, and `reset`. */
  STATE_CHANGE: "STATE_CHANGE",
} as const;

/** Stable snapshot of the game state, returned by `Game.snapshot` and event payloads. */
export type GameEventPayload = {
  board: BoardSnapshot;
  currentPlayer: PlayerSymbol;
  gameStatus: GameStatus;
};

/** Typed event map for `eventemitter3` listeners. */
export type GameEventMap = {
  /** Emitted after every state-changing action. */
  [GameEvent.STATE_CHANGE]: [payload: GameEventPayload];
};

/** Internal helper type for event listener registration. */
export type EventEmit<T> = <K extends keyof GameEventMap>(
  event: K,
  fn: (...args: GameEventMap[K]) => void,
) => T;

/** Internal contract for game state, rules, history and domain events. */
export interface IGame {
  on: EventEmit<this>;
  off: EventEmit<this>;

  /** Cached domain snapshot; UI consumers observe the full session snapshot. */
  readonly snapshot: GameEventPayload;

  /** Current game status. */
  readonly gameStatus: GameStatus;

  /** Symbol of the player whose turn it is. */
  readonly currentPlayer: PlayerSymbol;

  /** Current board state as a read-only snapshot. */
  readonly board: BoardSnapshot;

  /** Number of moves retained in history, including future moves after restore. */
  readonly movesCount: number;
  readonly variant: VariantDescriptor;
  readonly rules: GameRules;
  /** The move that produced the current position, or null on an empty board. */
  readonly lastMove: GameMove | null;
  /** Frozen small-board state of the current position; null for a single board. */
  readonly ultimate: UltimateState | null;
  /** Symbols that vanish next; null for a variant without a symbol limit. */
  readonly vanishing: VanishingState | null;
  /** The cell that the last move emptied, or null when it removed no symbol. */
  readonly removedCell: number | null;
  validateMove(index: number): PlayerMoveStatus;
  isLegalMove(index: number): boolean;
  getLegalMoves(): readonly number[];

  /** Resets the game to its initial state. */
  reset: () => void;

  /** Checks whether the field at the given 0-based index is already occupied. */
  isFieldSelectedByIndex: (index: number) => boolean;

  /** Places the current player's symbol at the given 0-based index. */
  savePlayerMove: (index: number) => PlayerMoveStatus;

  /** Ends a running game as a loss of `player`, keeping the board and moves. */
  forfeit: (player: PlayerSymbol, reason: ForfeitReason) => void;

  /** Ends a running game as an agreed draw, keeping the board and moves. */
  agreeDraw: () => void;

  /** Restores the game to a previous state at the given history index. */
  backToMove: (index: number) => BackToMoveStatus;
}

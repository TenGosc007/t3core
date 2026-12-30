import type { ForfeitResult, PlayMoveResult, RestartResult, StartResult, StopResult, UndoResult, UndoToResult } from "./results";
import type { SessionSnapshot } from "./state/types";
import type { ForfeitReason, GameMove } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { GameStatus } from "@/game/types/Game.types";
import type { PlayerSymbol } from "@/game/types/Symbol.types";
import type { EventEmitter } from "eventemitter3";

/** Options for AI-vs-AI autoplay. */
export type RunOptions = {
  /**
   * Pause in milliseconds before each move, so people can follow the game.
   * The snapshot shows ai-ready during each pause and ai-thinking while a move
   * is calculated; stop(), restart(), a valid undo and dispose() end a pause at
   * once. Omitted or 0 plays without pauses. A finite number from 0 to
   * 2147483647, the largest delay a JavaScript timer supports.
   */
  readonly moveDelayMs?: number;
};

/**
 * Untyped event handler used internally by sessions to back the typed
 * `on`/`off` API. BaseSession isolates payload casts at the emitter boundary;
 * callers retain event-specific payload types through `on`/`off`/`_emit`.
 */
export type SessionHandler = (payload: Record<string, unknown>) => void;

/** Internal emitter owned by BaseSession and shared by all session modes. */
export type SessionEmitter = EventEmitter<Record<string, SessionHandler>>;

export type {
  AgreeDrawResult,
  ForfeitResult,
  PlayMoveResult,
  ReceiveMoveResult,
  RestartResult,
  RunResult,
  StartResult,
  StepResult,
  StopResult,
  UndoResult,
  UndoToResult,
} from "./results";

/**
 * Gameplay event union. on()/off() handlers receive the payload without type.
 * Events describe effects; subscribe() supplies complete render state first.
 */
export type GameSessionEvent =
  /**
   * A move has been applied and its snapshot published. `removed` is the
   * zero-based cell whose symbol vanished with this move, or null.
   */
  | ({ type: "move"; readonly removed: number | null } & GameMove)
  /** AI calculation is about to begin, after the thinking snapshot is published. */
  | { type: "ai-thinking"; player: PlayerSymbol }
  /** Control passes to the next player, or start() announces the human opening. */
  | { type: "turn"; player: PlayerSymbol }
  /** A terminal move has produced a win or draw, or forfeit() or agreeDraw() ended the game without a move event. */
  | { type: "finished"; result: GameStatus };

/** Event type — used as the key in `on`/`off` for typed dispatch. */
export type GameSessionEventType = GameSessionEvent["type"];

/**
 * Maps an event type to its payload **without** the `type` field. Used by
 * `on`/`off` so a handler for `move` receives `{ player, position, removed }`,
 * without `type`.
 */
export type GameSessionEventPayload<K extends GameSessionEventType> = Omit<
  Extract<GameSessionEvent, { type: K }>,
  "type"
>;

/**
 * Common contract for human-driven sessions (`PvPGame`, `SinglePlayerGame`).
 * `RemoteGame` has the same actions and `receiveMove()`, but its facade has no
 * restart. `AIGame` does NOT implement this interface — it has `step()`/`run()`
 * instead of `playMove()`/`start()`.
 */
export interface GameSession {
  /** Starts or resumes play; repeated starts do not replay opening events. */
  start(): Promise<StartResult>;

  playMove(index: number): Promise<PlayMoveResult>;
  restart(): Promise<RestartResult>;
  stop(): StopResult;
  undo(): UndoResult;
  undoTo(movesCount: number): UndoToResult;
  forfeit(player: PlayerSymbol, reason?: ForfeitReason): ForfeitResult;
  dispose(): void;
  on<K extends GameSessionEventType>(
    event: K,
    handler: (payload: GameSessionEventPayload<K>) => void,
  ): this;
  off<K extends GameSessionEventType>(
    event: K,
    handler: (payload: GameSessionEventPayload<K>) => void,
  ): this;

  readonly board: BoardSnapshot;
  readonly currentPlayer: PlayerSymbol;
  readonly gameStatus: GameStatus;
  readonly snapshot: SessionSnapshot;
  getSnapshot(): SessionSnapshot;
  subscribe(callback: () => void): () => void;
  readonly movesCount: number;
}

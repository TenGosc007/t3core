/** Shared action outcomes and serializable session errors. */
import type { FinishedGameStatus } from "@/game/contracts";

/**
 * AI failure category: provider initialization, any other calculation failure,
 * an illegal answer, or a provider-owned timeout. `ENGINE_ERROR_CODES` lists them.
 */
export type EngineErrorCode =
  | "ai_initialization_failed"
  | "ai_failed"
  | "illegal_ai_move"
  | "ai_timeout";

/** Serializable AI failure exposed in action results and error-phase snapshots. */
export type EngineError = {
  /** Initialization, calculation, illegal-answer or provider-owned timeout category. */
  readonly code: EngineErrorCode;
  /** Human-readable failure description. */
  readonly message: string;
};

/** Expected action refusal; it does not put the session into the error phase. */
export type RejectionReason =
  | "not_started"
  | "paused"
  | "game_finished"
  | "busy"
  | "invalid_index"
  | "already_selected"
  | "wrong_small_board"
  | "small_board_closed"
  | "wrong_turn"
  | "duplicate_move"
  | "move_conflict"
  | "move_gap"
  | "invalid_move_number"
  | "no_history"
  | "invalid_undo_target"
  | "session_error"
  | "disposed"
  | "disabled";

/** Completed action; value is undefined except for the terminal result from run(). */
export type ActionSuccess<T = void> = {
  readonly status: "success";
  /** Action-specific success payload. */
  readonly value: T;
};

/** Expected refusal without applying the requested move or entering the AI error phase. */
export type ActionRejected<Reason extends RejectionReason> = {
  readonly status: "rejected";
  /** Machine-readable reason for refusing the action. */
  readonly reason: Reason;
};

/** Superseded operation; render the current snapshot instead of using an old result. */
export type ActionAborted = { readonly status: "aborted" };

/** Active AI failure; the snapshot also exposes the error and blocks further play. */
export type ActionError = {
  readonly status: "error";
  /** Serializable failure from the active AI operation. */
  readonly error: EngineError;
};

/**
 * Discriminated action outcome: success, rejected, aborted or error.
 * Narrow status before reading value, reason or error. AI failures are data and
 * invalid configuration throws. Application callback exceptions are reported as
 * uncaught and never change a result.
 * @typeParam T - Success payload; void except for run()'s terminal result.
 * @typeParam Reason - Refusals permitted by the particular action.
 */
export type ActionResult<
  T = void,
  Reason extends RejectionReason = RejectionReason,
> = ActionSuccess<T> | ActionRejected<Reason> | ActionAborted | ActionError;

/** Start/resume outcome; success carries undefined and may include an AI opening. */
export type StartResult = ActionResult<
  void,
  "busy" | "session_error" | "disposed"
>;

/**
 * Why the rules refuse a move of the current player. On ultimate-9x9,
 * wrong_small_board: the previous move sends the player to another small board,
 * named by snapshot.ultimate.activeBoard; small_board_closed: any open small
 * board is allowed, but this one is already won.
 */
export type MoveRefusal =
  | "game_finished"
  | "invalid_index"
  | "already_selected"
  | "wrong_small_board"
  | "small_board_closed";

/**
 * Human move outcome, including the awaited AI reply in singleplayer.
 * wrong_turn: in a remote game, the opponent is to move.
 */
export type PlayMoveResult = ActionResult<
  void,
  | "not_started"
  | "paused"
  | "busy"
  | MoveRefusal
  | "wrong_turn"
  | "session_error"
  | "disposed"
>;

/**
 * Outcome of a move received from the remote opponent. The number of the move
 * decides first: duplicate_move repeats a known move and can be ignored,
 * move_conflict contradicts one and move_gap skips one, so both sides must
 * compare their moves. wrong_turn: the next move belongs to the local player.
 */
export type ReceiveMoveResult = ActionResult<
  void,
  | "not_started"
  | "busy"
  | MoveRefusal
  | "wrong_turn"
  | "duplicate_move"
  | "move_conflict"
  | "move_gap"
  | "invalid_move_number"
  | "session_error"
  | "disposed"
>;

/** One AI move outcome; stepping a finished game is rejected. */
export type StepResult = ActionResult<
  void,
  "game_finished" | "busy" | "session_error" | "disposed"
>;

/** Success always contains a terminal result, never a still-running position. */
export type RunResult = ActionResult<
  FinishedGameStatus,
  "busy" | "session_error" | "disposed"
>;

/** Restart cancels existing work instead of refusing it as busy. */
export type RestartResult = ActionResult<void, "disposed">;

/**
 * Synchronous operations may be invalidated by a subscriber, but do not run AI.
 * disabled: the game was created with pause: false.
 */
export type StopResult =
  | ActionSuccess
  | ActionRejected<"disabled" | "disposed">
  | ActionAborted;

/**
 * Synchronous undo outcome; no_history refuses without cancelling pending work.
 * disabled: the game was created with undo: false.
 */
export type UndoResult =
  | ActionSuccess
  | ActionRejected<"no_history" | "disabled" | "disposed">
  | ActionAborted;

/**
 * Synchronous undoTo outcome. Valid targets are the snapshot's undoTargets and the
 * current movesCount; no_history and invalid_undo_target refuse without cancelling work.
 * disabled: the game was created with undo: false.
 */
export type UndoToResult =
  | ActionSuccess
  | ActionRejected<"no_history" | "invalid_undo_target" | "disabled" | "disposed">
  | ActionAborted;

/**
 * Synchronous forfeit outcome. It cancels pending AI work and may be superseded
 * by a callback, but never runs AI.
 */
export type ForfeitResult =
  | ActionSuccess
  | ActionRejected<"not_started" | "game_finished" | "disposed">
  | ActionAborted;

/** Synchronous agreeDraw outcome, with the refusals of a forfeit. */
export type AgreeDrawResult = ForfeitResult;

/** Internal completion of an operation that has already passed its guards. */
export type OperationResult = ActionSuccess | ActionAborted | ActionError;

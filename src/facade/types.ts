import type { CapabilitiesOptions, GameCapabilities, SelectableVariant, VariantsOptions } from "./catalog/types";
import type { PvpOptions, SinglePlayerOptions, AivsAiOptions, HumanOptions, RemoteOptions, TicTacToeOptions } from "./options";
import type { AIProvider } from "@/ai/providers/types";
import type { ForfeitReason } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { GameStatus } from "@/game/types/Game.types";
import type { PlayerSymbol } from "@/game/types/Symbol.types";
import type { SessionMode, SnapshotFor } from "@/sessions/state/types";
import type {
  GameSessionEventPayload,
  GameSessionEventType,
  AgreeDrawResult,
  ForfeitResult,
  PlayMoveResult,
  ReceiveMoveResult,
  RestartResult,
  StepResult,
  StopResult,
  UndoResult,
  UndoToResult,
  RunOptions,
  RunResult,
  StartResult,
} from "@/sessions/types";

export type { PvpOptions, SinglePlayerOptions, AivsAiOptions, HumanOptions, RemoteOptions, TicTacToeOptions } from "./options";

/** Common read-only accessors shared by all instance interfaces. */
type InstanceAccessors<Mode extends SessionMode> = {
  /** Frozen board in row-major order; empty cells contain numeric labels. */
  readonly board: BoardSnapshot;
  /** O/X symbol to move; O opens each new game. After a win or draw, the player who would move next. */
  readonly currentPlayer: PlayerSymbol;
  /** Current running, win or draw result; lifecycle is exposed through snapshot.phase. */
  readonly gameStatus: GameStatus;
  /** The same frozen, cached session state returned by getSnapshot(). */
  readonly snapshot: SnapshotFor<Mode>;
  /**
   * Reads the complete session state without causing notifications.
   * This function is bound and stable. Its result keeps the same reference until
   * state changes. Phase-only updates preserve the board, legalMoves, moves,
   * undoTargets, ultimate and vanishing references, except that disposal replaces undoTargets with an
   * empty array. `moves` keeps its reference until a move, undo or restart, so
   * it can be a memoization key.
   * @returns A frozen snapshot suitable for an external store subscription.
   */
  getSnapshot(): SnapshotFor<Mode>;
  /** Number of moves that produced the current position, including after undo. */
  readonly movesCount: number;
  /**
   * Milliseconds spent in the current turn so far, for a running clock; null
   * without the timing option. A human turn, local or remote, counts from the
   * previous move or the start of the game, an AI turn from the start of its
   * calculation; other phases report 0. Reading it publishes nothing. This function is bound and
   * stable, so a timer can call it directly.
   * @example
   * const { timing, currentPlayer } = game.getSnapshot();
   * const shown = (timing?.playerTimeMs[currentPlayer] ?? 0) + (game.getTurnElapsedMs() ?? 0);
   */
  getTurnElapsedMs(): number | null;
};

/** Shared observation, events and lifecycle actions. */
type InstanceEvents = {
  /**
   * Observes snapshot changes, including phase changes without a board move.
   * Registration does not invoke the callback; read getSnapshot() once to render.
   * This function is bound and stable. Registrations after disposal are inert.
   * A callback exception is reported as uncaught (rethrown in a microtask); it
   * does not stop later subscribers or the action, nor change its result.
   * @param callback - Synchronous listener; read getSnapshot() inside it.
   * @returns Independent, idempotent unsubscribe function for this registration.
   * @example
   * const unsubscribe = game.subscribe(() => render(game.getSnapshot()));
   * render(game.getSnapshot());
   * // Call unsubscribe() when removing this subscription.
   */
  subscribe(callback: () => void): () => void;
  /**
   * Registers a synchronous gameplay listener. Snapshots are published before
   * their gameplay events; use subscribe() for rendering the complete state.
   * A handler exception is reported as uncaught (rethrown in a microtask); it
   * does not stop later handlers or the action, nor change its result.
   * @param event - move, turn, ai-thinking or finished.
   * @param handler - Listener receiving the event-specific payload.
   */
  on<K extends GameSessionEventType>(
    event: K,
    handler: (payload: GameSessionEventPayload<K>) => void,
  ): unknown;
  /**
   * Removes a gameplay listener registered with on().
   * @param event - Event used during registration.
   * @param handler - The same function reference passed to on().
   */
  off<K extends GameSessionEventType>(
    event: K,
    handler: (payload: GameSessionEventPayload<K>) => void,
  ): unknown;
  /**
   * Synchronously cancels pending work and pauses without clearing the board.
   * Resume with start() in human modes or step()/run() in AI-vs-AI.
   * In idle, paused, finished or error state with no pending work, this is a no-op.
   * A game created with pause: false refuses it with disabled and keeps running.
   * @returns Success, disabled/disposed refusal or aborted if a callback supersedes the action.
   */
  stop(): StopResult;
  /**
   * Cancels pending work and restores the previous decision without starting AI.
   * PvP and AI-vs-AI undo one ply. Singleplayer undoes the last human move and
   * its AI reply, if any. An AI opening alone cannot be undone.
   * A valid undo clears AI errors and preserves pause, and idle before the start. No history means no cancellation.
   * A game created with undo: false refuses it with disabled.
   * @returns Success, no_history/disabled/disposed refusal, or aborted after a superseding callback.
   */
  undo(): UndoResult;
  /**
   * Restores an earlier position in one step, like repeated undo() calls but with
   * a single cancellation and notification. Valid targets are the snapshot's
   * undoTargets; the same rules apply as for undo(), so singleplayer restores
   * only positions where the human is to move. The current movesCount is also
   * accepted: it succeeds without changes, cancellation or notifications, so a
   * history view can list the current position.
   * @param movesCount - Number of moves in the position to restore, from undoTargets,
   *   or the current movesCount.
   * @returns Success, a no_history/invalid_undo_target/disabled/disposed refusal, or
   *   aborted after a superseding callback. Refusals do not cancel pending work.
   *   A game created with undo: false refuses every target, the current one included.
   * @example
   * const [first] = game.snapshot.undoTargets;
   * if (first !== undefined) game.undoTo(first); // Back to the earliest restorable position.
   */
  undoTo(movesCount: number): UndoToResult;
  /**
   * Permanently closes the game, cancels work, releases AI resources and removes
   * listeners. Repeated disposal is safe; the final snapshot remains readable.
   * Later actions refuse with disposed. For a reusable pause, call stop().
   * Never throws: subscriber and provider cleanup exceptions are reported as
   * uncaught (rethrown in a microtask) after cleanup completes.
   */
  dispose(): void;
};

/** Ending a human-driven game before a line or draw decides it. */
type ForfeitAction = {
  /**
   * Ends the game: `player` loses and the opponent wins without a completed line.
   * Use it for a resignation, or to record a timeout or a player who left, which
   * your application detects. In a remote game, call it on both sides.
   * Works in either player's turn, while the AI calculates, while paused and
   * after an AI failure, also with pause: false.
   * Cancels pending work, publishes one finished snapshot and emits finished
   * without a move event. The board and moves stay, so undo() removes the
   * result together with the last decision, and replaying the moves does not
   * reproduce it.
   * @param player - The symbol that loses. In singleplayer only the human's symbol.
   * @param reason - resignation (default), timeout or abandonment.
   * @returns Success, a not_started/game_finished/disposed refusal, or aborted
   *   after a superseding callback.
   * @throws {TypeError} If an argument is not a string.
   * @throws {RangeError} If the symbol or reason is unsupported, or the symbol is
   *   the AI's. Validate untrusted input with isPlayerSymbol() and isForfeitReason().
   * @example
   * game.forfeit("X"); // X resigns and O wins.
   * game.forfeit("X", "timeout");
   */
  forfeit(player: PlayerSymbol, reason?: ForfeitReason): ForfeitResult;
};

/** Starting over; a remote game has none, because both sides must agree on a new game. */
type RestartAction = {
  /**
   * Cancels pending work, clears the board and history, including initialMoves, and clears AI errors.
   * Human-driven games start automatically, including an AI opening when needed.
   * AI-vs-AI returns to ai-ready; call step() or run() to continue.
   * Retains AI resources and their RNG sequences.
   * @returns Success, disposed refusal, cancellation or an AI failure during opening.
   */
  restart(): Promise<RestartResult>;
};

/** Ending a game between two people by agreement. */
type AgreeDrawAction = {
  /**
   * Ends the game as a draw that both players agreed on. Your application asks
   * the players; this call only records their agreement. It works in the same
   * phases as forfeit() and has the same effects and refusals.
   * @returns Success, a not_started/game_finished/disposed refusal, or aborted
   *   after a superseding callback.
   */
  agreeDraw(): AgreeDrawResult;
};

/** PvP instance with human input and shared lifecycle actions. No `step`/`run`. */
export interface PvPInstance extends InstanceAccessors<"pvp">, InstanceEvents, RestartAction, ForfeitAction, AgreeDrawAction {
  /**
   * Starts or resumes local play. O opens a new game.
   * Repeated starts on active or finished games do not replay opening events.
   * @returns Success or a busy/session_error/disposed refusal; callbacks may supersede it.
   */
  start(): Promise<StartResult>;
  /**
   * Applies one move for the current player. Call start() before the first move.
   * @param index - Zero-based row-major cell index, below rows × columns of the variant (0 through 8 on classic-3x3).
   * @returns An action result; invalid input is rejected without changing the board.
   */
  playMove(index: number): Promise<PlayMoveResult>;
  /** Local play with two human-controlled symbols. */
  readonly mode: "pvp";
}

/** Single Player instance — same surface as PvP. No `step`/`run`. */
export interface SinglePlayerInstance
  extends InstanceAccessors<"singleplayer">, InstanceEvents, RestartAction, ForfeitAction {
  /**
   * Starts or resumes play, awaiting an AI opening when the human is X.
   * Construction makes no moves: subscribe before calling this method.
   * Repeated starts on active or finished games do not replay turns.
   * @returns Success, refusal, cancellation or a serializable AI failure.
   */
  start(): Promise<StartResult>;
  /**
   * Applies a human move and awaits the AI reply unless the human ends the game.
   * Snapshots expose ai-thinking while waiting, then human-turn or finished.
   * @param index - Zero-based row-major cell index, below rows × columns of the variant (0 through 8 on classic-3x3).
   * @returns Success, refusal, cancellation or a serializable AI failure.
   */
  playMove(index: number): Promise<PlayMoveResult>;
  /** One human symbol against one AI-controlled symbol. */
  readonly mode: "singleplayer";
}

/** AI-vs-AI instance with stepping, autoplay and shared lifecycle actions. No `playMove`/`start`. */
export interface AivsAiInstance extends InstanceAccessors<"aivsai">, InstanceEvents, RestartAction {
  /**
   * Starts or resumes AI-vs-AI and calculates exactly one move.
   * A nonterminal move returns to ai-ready; no start() call is required.
   * @returns Success, refusal (including game_finished), cancellation or AI failure.
   */
  step(): Promise<StepResult>;
  /**
   * Starts or resumes AI-vs-AI autoplay until a win, draw, cancellation or failure.
   * Publishes each move. Calling run() again after completion returns the existing
   * result without new moves or notifications. Use stop() to interrupt autoplay.
   * With moveDelayMs, waits before each move in the ai-ready phase so people can
   * follow the game; steps never overlap and stop(), restart(), a valid undo or
   * dispose() end a pause immediately.
   * @param options - Optional pause before each move; omitted plays without pauses.
   * @returns An action result whose success value is the terminal win or draw.
   * @throws {TypeError} If options are not an object, contain unknown keys, or
   *   moveDelayMs is not a number. The returned promise rejects.
   * @throws {RangeError} If moveDelayMs is outside 0 to 2147483647.
   * @example
   * const game = new TicTacToe({ mode: "aivsai" });
   * const result = await game.run({ moveDelayMs: 500 }); // Half a second per move.
   */
  run(options?: RunOptions): Promise<RunResult>;
  /** Two independently configured AI-controlled symbols. */
  readonly mode: "aivsai";
}

/**
 * One side of a game between two devices. Your application carries the moves:
 * it sends each local move and passes the opponent's to receiveMove().
 * undo(), undoTo() and stop() are refused with disabled, and there is no
 * restart(): create a new game for a rematch.
 */
export interface RemoteInstance extends InstanceAccessors<"remote">, InstanceEvents, ForfeitAction, AgreeDrawAction {
  /**
   * Starts the game, or continues it after initialMoves. The phase becomes
   * human-turn when the local player is to move, otherwise remote-turn.
   * Repeated starts do not replay opening events.
   * @returns Success or a busy/session_error/disposed refusal; callbacks may supersede it.
   */
  start(): Promise<StartResult>;
  /**
   * Applies a move of the local player. Send it to the opponent from the move
   * event, with movesCount as its number.
   * @param index - Zero-based row-major cell index.
   * @returns An action result; wrong_turn while the opponent is to move.
   */
  playMove(index: number): Promise<PlayMoveResult>;
  /**
   * Applies a move of the opponent that your application received. Safe for
   * untrusted, repeated and reordered messages: a move is applied only when it
   * is the next one, legal and the opponent's; anything else is refused and
   * changes nothing.
   * @param index - Zero-based row-major cell index.
   * @param moveNumber - Number of the move in the game, from 1: the opponent's
   *   movesCount after the move.
   * @returns An action result. duplicate_move can be ignored; after
   *   move_conflict or move_gap compare the moves of both sides.
   * @example
   * game.on("move", ({ player, position }) => {
   *   if (player === game.snapshot.localSymbol) send({ position, moveNumber: game.movesCount });
   * });
   * onMessage(({ position, moveNumber }) => game.receiveMove(position, moveNumber));
   */
  receiveMove(index: number, moveNumber: number): Promise<ReceiveMoveResult>;
  /** One local human against a human on another device. */
  readonly mode: "remote";
}

/** A human-driven instance (PvP or singleplayer) with start() and playMove(); narrow by mode. */
export type HumanInstance = PvPInstance | SinglePlayerInstance;

/** Game constructor and capability discovery; the instance API depends on mode. */
export interface TicTacToeConstructor {
  /**
   * Discovers compatible modes and engines without creating or initializing AI.
   * @param options - Variant and optional providers; defaults to classic-3x3 and built-ins.
   * @returns Frozen metadata for the selected variant.
   * @throws {TypeError} If query options or provider metadata are malformed, or IDs
   *   conflict. Metadata errors name the aiProviders position, the ID and the field.
   * @throws {RangeError} If the variant is unsupported.
   */
  getCapabilities(options?: CapabilitiesOptions): GameCapabilities;
  /**
   * Lists the variants a setup screen can offer for a play mode, in catalog order.
   * PvP and remote list every implemented variant; AI modes list only variants with at
   * least one compatible engine, including engines from aiProviders.
   * Never validates player options or creates engines.
   * @param options - Optional mode filter and additional providers; omitted mode lists every variant.
   * @returns A frozen list of the same frozen descriptors that getCapabilities() returns,
   *   typed with VariantId so an entry can be passed on without a guard.
   * @throws {TypeError} If the options or provider metadata are malformed, or IDs
   *   conflict. Metadata errors name the aiProviders position, the ID and the field.
   * @throws {RangeError} If the mode is unsupported.
   * @example
   * for (const variant of TicTacToe.getVariants({ mode: "singleplayer" })) {
   *   const { aiEngines } = TicTacToe.getCapabilities({ variant: variant.id });
   *   renderVariantOption(variant, aiEngines);
   * }
   */
  getVariants(options?: VariantsOptions): readonly SelectableVariant[];
  /**
   * Creates an idle PvP game. Subscribe, render once, then call start().
   * @param options - Local game configuration; no AI options are accepted.
   * @throws Throws synchronously for invalid configuration or provider metadata.
   * @example
   * const game = new TicTacToe({ mode: "pvp" });
   * await game.start();
   * await game.playMove(4);
   */
  new <const Providers extends readonly AIProvider[] = readonly []>(options: PvpOptions<Providers>): PvPInstance;
  /**
   * Creates an idle human-vs-AI game without calculating any moves.
   * @param options - Human symbol and AI configuration; defaults are O and normal alpha-beta.
   * @throws Throws synchronously for invalid configuration or provider construction failure.
   * @example
   * const game = new TicTacToe({ mode: "singleplayer", humanSymbol: "X" });
   * await game.start(); // AI plays O first.
   */
  new <const Providers extends readonly AIProvider[] = readonly []>(options: SinglePlayerOptions<Providers>): SinglePlayerInstance;
  /**
   * Creates an idle AI-vs-AI game. Call step() or run() to begin.
   * @param options - Two AI configurations, ordered O then X; omitted means two
   *   alpha-beta players at normal difficulty.
   * @throws Throws synchronously for invalid configuration or provider construction failure.
   * @example
   * const demo = new TicTacToe({ mode: "aivsai" });
   * const game = new TicTacToe({ mode: "aivsai", aiPlayers: [{}, { engine: "random" }] });
   * const result = await game.run();
   */
  new <const Providers extends readonly AIProvider[] = readonly []>(options: AivsAiOptions<Providers>): AivsAiInstance;
  /**
   * Creates an idle side of a game between two devices.
   * @param options - The symbol played here and, to resume, the moves so far.
   * @throws Throws synchronously for invalid configuration.
   * @example
   * const game = new TicTacToe({ mode: "remote", localSymbol: "O" });
   * await game.start();
   */
  new <const Providers extends readonly AIProvider[] = readonly []>(options: RemoteOptions<Providers>): RemoteInstance;
  /**
   * Creates a human-driven game whose mode (PvP or singleplayer) is chosen at runtime.
   * The result always has start() and playMove(); narrow it by mode for mode-specific data.
   * @param options - PvP or singleplayer configuration.
   * @throws Throws synchronously for invalid configuration or provider construction failure.
   * @example
   * const options: HumanOptions = vsComputer ? { mode: "singleplayer" } : { mode: "pvp" };
   * const game = new TicTacToe(options); // HumanInstance
   * await game.start();
   */
  new <const Providers extends readonly AIProvider[] = readonly []>(options: HumanOptions<Providers>): HumanInstance;
  /**
   * Creates a game whose mode is known only at runtime. Literal modes match the
   * overloads above and keep their precise instance types; narrow this result by mode.
   * @param options - Any mode-specific configuration.
   * @throws Throws synchronously for invalid configuration or provider construction failure.
   */
  new <const Providers extends readonly AIProvider[] = readonly []>(
    options: TicTacToeOptions<Providers>,
  ): PvPInstance | SinglePlayerInstance | AivsAiInstance | RemoteInstance;
}

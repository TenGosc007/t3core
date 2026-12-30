import type {
  ActionAborted,
  ActionError,
  ActionRejected,
  ActionSuccess,
  ForfeitResult,
  OperationResult,
  PlayMoveResult,
  RestartResult,
  StartResult,
  StopResult,
  UndoResult,
  UndoToResult,
} from "./results";
import type { GamePlayers, GameSettings, SessionIdentity, SessionSnapshot } from "./state/types";
import type {
  GameSessionEventPayload,
  GameSessionEventType,
  SessionEmitter,
  SessionHandler,
} from "./types";
import type { MoveStrategy } from "@/ai";
import type { ForfeitReason, PlayerSymbol } from "@/game/contracts";
import type { Game } from "@/game/Game";

import { EventEmitter } from "eventemitter3";

import { MoveStrategyError } from "@/ai";
import { disposeStrategies } from "@/ai/providers/disposeStrategies";
import { EXTERNAL_PLAYER } from "@/ai/providers/players";
import { PlayerMoveStatus } from "@/game/types/Game.types";

import { toEngineError } from "./engineError";
import { SessionOperation } from "./operations/SessionOperation";
import { reportUncaught } from "./reportUncaught";
import { getUndoTarget, getUndoTargets } from "./state/getUndoTarget";
import { SessionClock } from "./state/SessionClock";
import { SessionStore } from "./state/SessionStore";
import { validateForfeit } from "./validateForfeit";

export type { SessionOperation } from "./operations/SessionOperation";

/** Construction options shared by every session mode; the facade supplies all of them. */
export type SessionOptions = {
  /** Resolved game options; defaults allow undo and pause without timing. */
  readonly settings?: GameSettings;
  /** AI configuration of each symbol; defaults describe AI seats as external engines. */
  readonly players?: GamePlayers;
  /** Monotonic time source in milliseconds for the timing option; tests replace it. */
  readonly now?: () => number;
};

/** An AI move selected by an engine and how long the engine calculated. */
export type SelectedMove = ActionSuccess<number> & { readonly calculationMs: number };

const DEFAULT_SETTINGS: GameSettings = Object.freeze({ undo: true, pause: true, timing: false });

/** AI seats of a mode when the caller does not describe them. */
function defaultPlayers(identity: SessionIdentity): GamePlayers {
  switch (identity.mode) {
    case "pvp":
    case "remote": return Object.freeze({ O: null, X: null });
    case "aivsai": return Object.freeze({ O: EXTERNAL_PLAYER, X: EXTERNAL_PLAYER });
    case "singleplayer":
      return Object.freeze(identity.humanSymbol === "O" ? { O: null, X: EXTERNAL_PLAYER } : { O: EXTERNAL_PLAYER, X: null });
  }
}

/** Shared lifecycle, operation ownership, state publication and session events. */
export abstract class BaseSession {
  protected readonly _game: Game;
  protected readonly _emitter: SessionEmitter = new EventEmitter();
  protected _generation = 0;
  protected _busyOperation: SessionOperation | null = null;
  protected _disposed = false;
  private _latestOperation: SessionOperation | null = null;
  /** An operation that released its lock and is still delivering its events. */
  private _delivery: { operation: SessionOperation; done: Promise<void>; finish: () => void } | null = null;
  private readonly _store: SessionStore;
  protected readonly _settings: GameSettings;
  protected readonly _clock: SessionClock;

  constructor(
    game: Game,
    private readonly _identity: SessionIdentity,
    private readonly _ownedStrategies: readonly MoveStrategy[] = [],
    options: SessionOptions = {},
  ) {
    const settings = options.settings ?? DEFAULT_SETTINGS;
    if (settings.timing && (settings.undo || settings.pause)) {
      throw new RangeError("Timing requires undo and pause to be disabled.");
    }
    this._game = game;
    this._settings = Object.isFrozen(settings) ? settings : Object.freeze({ ...settings });
    this._clock = new SessionClock(settings.timing, options.now);
    const clock = this._clock;
    this._store = new SessionStore(game, {
      identity: _identity,
      settings: this._settings,
      players: options.players ?? defaultPlayers(_identity),
      timing: () => clock.current,
    });
  }

  get board() {
    return this.snapshot.board;
  }
  get currentPlayer() {
    return this.snapshot.currentPlayer;
  }
  get gameStatus() {
    return this.snapshot.gameStatus;
  }
  get snapshot(): SessionSnapshot {
    return this._store.getSnapshot();
  }
  get movesCount(): number {
    return this.snapshot.movesCount;
  }

  /** Time spent in the current turn so far; null without the timing option. */
  getTurnElapsedMs(): number | null {
    return this._clock.turnElapsed(this.snapshot.phase);
  }

  readonly getSnapshot = (): SessionSnapshot => this._store.getSnapshot();
  readonly subscribe = (callback: () => void): (() => void) =>
    this._disposed ? () => {} : this._store.subscribe(callback);

  async restart(): Promise<RestartResult> {
    if (this._disposed) return { status: "rejected", reason: "disposed" };
    const generation = this._invalidateOperations();
    if (!this._canBegin(generation)) return { status: "aborted" };
    const operation = this._beginOperation();
    try {
      this._game.reset();
      // A new game: human-driven modes start at once, AI-vs-AI at its next step or run.
      this._clock.reset();
      if (this._identity.mode !== "aivsai") this._clock.startGame();
      if (!this._isCurrent(operation)) return { status: "aborted" };
      if (this._identity.mode !== "aivsai" && !this._publish(operation, "idle")) {
        return { status: "aborted" };
      }
      const result = await this._resume(operation);
      return this._isCurrent(operation) ? result : { status: "aborted" };
    } finally {
      this._endOperation(operation);
    }
  }

  stop(): StopResult {
    if (this._disposed) return { status: "rejected", reason: "disposed" };
    if (!this._settings.pause) return { status: "rejected", reason: "disabled" };
    const phase = this.snapshot.phase;
    const inactive = phase === "idle" || phase === "paused" ||
      phase === "finished" || phase === "error";
    if (this._busyOperation === null && inactive) {
      return { status: "success", value: undefined };
    }
    const generation = this._invalidateOperations();
    if (!this._canBegin(generation)) return { status: "aborted" };
    const operation = this._beginOperation();
    try {
      return this._complete(operation, "paused");
    } finally {
      this._endOperation(operation);
    }
  }

  undo(): UndoResult {
    if (this._disposed) return { status: "rejected", reason: "disposed" };
    if (!this._settings.undo) return { status: "rejected", reason: "disabled" };
    const target = getUndoTarget(this._game, this._identity);
    if (target === null) return { status: "rejected", reason: "no_history" };
    return this._restore(target);
  }

  undoTo(movesCount: number): UndoToResult {
    if (this._disposed) return { status: "rejected", reason: "disposed" };
    if (!this._settings.undo) return { status: "rejected", reason: "disabled" };
    // History views list the current position too; selecting it changes nothing
    // and must not cancel pending work.
    if (movesCount === this.snapshot.movesCount) return { status: "success", value: undefined };
    const targets = getUndoTargets(this._game, this._identity);
    if (targets.length === 0) return { status: "rejected", reason: "no_history" };
    // Validate before cancelling, so a refused target leaves pending work intact.
    if (!targets.includes(movesCount)) return { status: "rejected", reason: "invalid_undo_target" };
    return this._restore(movesCount);
  }

  /** Restores a validated undo target in one operation and one publication. */
  private _restore(target: number): ActionSuccess | ActionAborted {
    // A game created with initial moves can be undone before it starts, and stays idle then.
    const { phase } = this.snapshot;
    const kept = phase === "paused" || phase === "idle" ? phase : this._readyPhase;
    const generation = this._invalidateOperations();
    if (!this._canBegin(generation)) return { status: "aborted" };
    const operation = this._beginOperation();
    try {
      this._game.backToMove(target);
      if (!this._isCurrent(operation)) return { status: "aborted" };
      return this._complete(operation, kept);
    } finally {
      this._endOperation(operation);
    }
  }

  /** Ends the game as a loss of `player`, in any phase between start() and the result. */
  forfeit(player: PlayerSymbol, reason: ForfeitReason = "resignation"): ForfeitResult {
    validateForfeit(player, reason, this._identity);
    return this._endEarly(() => this._game.forfeit(player, reason));
  }

  /** Publishes a result that no move produced; `end` applies it to the running Game. */
  protected _endEarly(end: () => void): ForfeitResult {
    if (this._disposed) return { status: "rejected", reason: "disposed" };
    if (this.snapshot.phase === "idle") return { status: "rejected", reason: "not_started" };
    if (this._game.gameStatus.status !== "running") return { status: "rejected", reason: "game_finished" };
    const generation = this._invalidateOperations();
    if (!this._canBegin(generation)) return { status: "aborted" };
    const operation = this._beginOperation();
    try {
      this._clock.recordEarlyEnd(this._game.currentPlayer, this.snapshot.phase);
      end();
      if (!this._publish(operation, "finished", true)) return { status: "aborted" };
      this._emit("finished", { result: this._game.gameStatus });
      return this._outcome(operation);
    } finally {
      this._endOperation(operation);
    }
  }

  /** Never throws: subscriber and provider cleanup exceptions are reported as uncaught. */
  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;
    this._invalidateOperations();
    this._store.publish("disposed", this.snapshot.error);
    this._store.clear();
    this._emitter.removeAllListeners();
    for (const failure of disposeStrategies(this._ownedStrategies)) reportUncaught(failure);
  }

  on<K extends GameSessionEventType>(
    event: K,
    handler: (payload: GameSessionEventPayload<K>) => void,
  ): this {
    if (!this._disposed) this._emitter.on(event, handler as SessionHandler);
    return this;
  }

  off<K extends GameSessionEventType>(
    event: K,
    handler: (payload: GameSessionEventPayload<K>) => void,
  ): this {
    this._emitter.off(event, handler as SessionHandler);
    return this;
  }

  /** The phase of a running position that waits for its next move. */
  protected get _readyPhase(): "human-turn" | "remote-turn" | "ai-ready" {
    if (this._identity.mode === "aivsai") return "ai-ready";
    const { localSymbol } = this._identity;
    return localSymbol === null || localSymbol === this._game.currentPlayer ? "human-turn" : "remote-turn";
  }

  protected async _startSession(): Promise<StartResult> {
    if (this._delivering && this._superseded(await this._afterDelivery())) return { status: "aborted" };
    const refusal = this._availability();
    if (refusal) return { status: "rejected", reason: refusal };
    const { board, phase } = this.snapshot;
    if (board === this._game.board && (phase === "human-turn" || phase === "remote-turn" || phase === "finished")) {
      return { status: "success", value: undefined };
    }
    this._clock.startGame();
    const operation = this._beginOperation();
    try {
      const result = await this._resume(operation);
      return this._isCurrent(operation) ? result : { status: "aborted" };
    } finally {
      this._endOperation(operation);
    }
  }

  protected async _resume(operation: SessionOperation): Promise<OperationResult> {
    const finished = this._game.gameStatus.status !== "running";
    if (!this._publish(operation, finished ? "finished" : this._readyPhase, true)) {
      return { status: "aborted" };
    }
    if (!finished && this._identity.mode !== "aivsai") {
      this._emit("turn", { player: this._game.currentPlayer });
    }
    return this._outcome(operation);
  }

  protected _availability(): "disposed" | "busy" | "session_error" | null {
    if (this._disposed) return "disposed";
    if (this._busyOperation !== null) return "busy";
    if (this.snapshot.phase === "error" && this.snapshot.board === this._game.board) {
      return "session_error";
    }
    return null;
  }

  protected _playRefusal(index: number): Extract<PlayMoveResult, { status: "rejected" }> | null {
    const unavailable = this._availability();
    if (unavailable) return { status: "rejected", reason: unavailable };
    switch (this.snapshot.phase) {
      case "idle": return { status: "rejected", reason: "not_started" };
      case "paused": return { status: "rejected", reason: "paused" };
      case "finished": return { status: "rejected", reason: "game_finished" };
      // The AI owns the turn even while a cancellation has released the lock
      // and abort listeners run before the paused snapshot is published.
      case "ai-thinking": return { status: "rejected", reason: "busy" };
      case "remote-turn": return { status: "rejected", reason: "wrong_turn" };
      default: break;
    }
    return this._moveRefusal(index);
  }

  /** Why the rules refuse a move of the current player, or null for a legal one. */
  protected _moveRefusal(
    index: number,
  ): ActionRejected<"game_finished" | "illegal_move" | "invalid_index" | "already_selected"> | null {
    // Validate before claiming an operation, so a rejected move from a callback
    // cannot supersede the operation that is still delivering its events.
    const status = this._game.validateMove(index);
    if (status === PlayerMoveStatus.SUCCESS) return null;
    if (status === PlayerMoveStatus.GAME_NOT_RUNNING) return { status: "rejected", reason: "game_finished" };
    return { status: "rejected", reason: status };
  }

  protected get _delivering(): boolean {
    return this._delivery !== null;
  }

  /**
   * Waits until the delivering operation has emitted its move/turn events, so a
   * callback-initiated action cannot suppress them. Check `_delivering` first to
   * keep the undelayed path synchronous, and pass the result to `_superseded()`
   * in the caller: its own continuation resumes later than this helper returns.
   * @example if (this._delivering && this._superseded(await this._afterDelivery())) return aborted;
   * @returns The generation observed before waiting.
   */
  protected async _afterDelivery(): Promise<number> {
    const generation = this._generation;
    while (this._delivery !== null) await this._delivery.done;
    return generation;
  }

  /** Restart, stop, undo or dispose happened since `generation` was observed. */
  protected _superseded(generation: number): boolean {
    return this._disposed || this._generation !== generation;
  }

  private _startDelivery(operation: SessionOperation): void {
    if (this._delivery?.operation === operation) return;
    this._finishDelivery();
    let finish = () => {};
    const done = new Promise<void>((resolve) => { finish = resolve; });
    this._delivery = { operation, done, finish };
  }

  private _finishDelivery(operation?: SessionOperation): void {
    const delivery = this._delivery;
    if (delivery === null || (operation !== undefined && delivery.operation !== operation)) return;
    this._delivery = null;
    delivery.finish();
  }

  protected _beginOperation(): SessionOperation {
    const operation = new SessionOperation(this._generation);
    this._busyOperation = operation;
    this._latestOperation = operation;
    return operation;
  }

  protected _invalidateOperations(): number {
    const generation = ++this._generation;
    const previous = this._latestOperation;
    this._latestOperation = null;
    this._busyOperation = null;
    // Abort listeners run synchronously and may initiate newer work.
    previous?.cancel();
    return generation;
  }

  private _canBegin(generation: number): boolean {
    return !this._disposed && this._generation === generation && this._latestOperation === null;
  }

  protected _isCurrent(operation: SessionOperation): boolean {
    return !this._disposed && this._generation === operation.generation &&
      this._latestOperation === operation;
  }

  protected _release(operation: SessionOperation): void {
    if (this._busyOperation === operation) this._busyOperation = null;
  }

  protected _outcome(operation: SessionOperation): ActionSuccess | ActionAborted {
    return this._isCurrent(operation)
      ? { status: "success", value: undefined }
      : { status: "aborted" };
  }

  protected _complete(
    operation: SessionOperation,
    phase: SessionSnapshot["phase"],
  ): ActionSuccess | ActionAborted {
    return this._publish(operation, phase, true)
      ? { status: "success", value: undefined }
      : { status: "aborted" };
  }

  protected _publish(
    operation: SessionOperation,
    phase: SessionSnapshot["phase"],
    complete = false,
  ): boolean {
    if (!this._isCurrent(operation)) return false;
    if (complete) {
      this._release(operation);
      this._startDelivery(operation);
    }
    this._store.publish(phase);
    return this._isCurrent(operation);
  }

  protected async _selectMove(
    operation: SessionOperation,
    strategy: MoveStrategy,
    aiSymbol: PlayerSymbol,
    opponentSymbol: PlayerSymbol,
  ): Promise<SelectedMove | ActionAborted | ActionError> {
    const signal = operation.beginRequest();
    const startedAt = this._clock.now();
    this._clock.beginAIRequest(signal, startedAt);
    try {
      const selected = await operation.waitFor(strategy.calculateMove(this._game.board, {
        aiSymbol, opponentSymbol, gameStatus: this._game.gameStatus, lastMove: this._game.lastMove,
        moves: this._game.moves,
      }, { signal }));
      const calculationMs = this._clock.now() - startedAt;
      operation.finishRequest(signal);
      if (!this._isCurrent(operation) || selected.status === "aborted") {
        this._clock.endAIRequest(signal);
        return { status: "aborted" };
      }
      if (!this._game.isLegalMove(selected.value)) {
        throw new MoveStrategyError("illegal_move", "Strategy returned an illegal index: " + selected.value);
      }
      // The clock keeps timing the turn until the caller records this move.
      return { ...selected, calculationMs };
    } catch (error) {
      operation.finishRequest(signal);
      this._clock.endAIRequest(signal);
      if (!this._isCurrent(operation)) return { status: "aborted" };
      return this._failAI(operation, error);
    }
  }

  /** Publication reports subscriber exceptions itself, so the AI error is always returned. */
  private _failAI(operation: SessionOperation, cause: unknown): ActionError | ActionAborted {
    const error = toEngineError(cause);
    this._release(operation);
    this._store.publish("error", error);
    return this._isCurrent(operation) ? { status: "error", error } : { status: "aborted" };
  }

  protected _endOperation(operation: SessionOperation): void {
    this._finishDelivery(operation);
    if (this._busyOperation !== operation) return;
    this._release(operation);
    const interrupted = this.snapshot.phase === "ai-thinking" ||
      this.snapshot.board !== this._game.board;
    if (this._isCurrent(operation) && interrupted) {
      try {
        this._store.publish("paused");
      } catch {
        // Application callbacks cannot throw here; preserve the original internal exception.
      }
    }
  }

  protected _emit<K extends GameSessionEventType>(
    event: K,
    payload: GameSessionEventPayload<K>,
  ): void {
    const generation = this._generation;
    const operation = this._latestOperation;
    for (const handler of this._emitter.listeners(event)) {
      if (this._disposed || this._generation !== generation ||
          this._latestOperation !== operation) break;
      if (!this._emitter.listeners(event).includes(handler)) continue;
      // An application exception must not skip later handlers or interrupt the operation.
      try {
        handler(payload as Record<string, unknown>);
      } catch (error) {
        reportUncaught(error);
      }
    }
  }
}

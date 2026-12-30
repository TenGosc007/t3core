import type { SessionOperation, SessionOptions } from "./BaseSession";
import type { OperationResult, RunResult, StepResult } from "./results";
import type { RunOptions } from "./types";
import type { MoveStrategy } from "@/ai";
import type { Game } from "@/game/Game";

import { otherSymbol } from "@/game/constants";

import { BaseSession } from "./BaseSession";
import { parsePlayerSymbol } from "./state/createSnapshot";

/** The largest delay setTimeout supports; longer delays would fire immediately. */
const MAX_DELAY_MS = 2_147_483_647;

/** Validates run options from JavaScript callers; returns the pause before each move. */
function readMoveDelay(options: unknown): number {
  if (options === undefined) return 0;
  if (typeof options !== "object" || options === null || Array.isArray(options)) {
    throw new TypeError("Run options must be an object.");
  }
  for (const key of Object.keys(options)) {
    if (key !== "moveDelayMs") throw new TypeError("Unsupported run option: " + key);
  }
  const delay = "moveDelayMs" in options ? options.moveDelayMs : undefined;
  if (delay === undefined) return 0;
  if (typeof delay !== "number" || Number.isNaN(delay)) throw new TypeError("moveDelayMs must be a number.");
  if (!Number.isFinite(delay) || delay < 0 || delay > MAX_DELAY_MS) {
    throw new RangeError("moveDelayMs must be between 0 and " + MAX_DELAY_MS + ".");
  }
  return delay;
}

/** AI-vs-AI orchestration with individual steps or continuous play. */
export class AIGame extends BaseSession {
  private readonly _strategies: readonly [MoveStrategy, MoveStrategy];

  constructor(options: { game: Game; strategies: [MoveStrategy, MoveStrategy] } & SessionOptions) {
    super(options.game, { mode: "aivsai", humanSymbol: null, localSymbol: null }, options.strategies, options);
    this._strategies = options.strategies;
  }

  // Called through the facade wrapper, which fallow does not resolve.
  // fallow-ignore-next-line unused-class-member
  async step(): Promise<StepResult> {
    if (this._delivering && this._superseded(await this._afterDelivery())) return { status: "aborted" };
    const refusal = this._availability();
    if (refusal) return { status: "rejected", reason: refusal };
    if (this._game.gameStatus.status !== "running") return { status: "rejected", reason: "game_finished" };
    this._clock.startGame();
    const operation = this._beginOperation();
    try {
      const result = await this._performStep(operation, "ai-ready", true);
      return this._isCurrent(operation) ? result : { status: "aborted" };
    } finally {
      this._endOperation(operation);
    }
  }

  // fallow-ignore-next-line unused-class-member
  async run(options?: RunOptions): Promise<RunResult> {
    const moveDelayMs = readMoveDelay(options);
    if (this._delivering && this._superseded(await this._afterDelivery())) return { status: "aborted" };
    const refusal = this._availability();
    if (refusal) return { status: "rejected", reason: refusal };
    if (this.snapshot.gameStatus.status !== "running") {
      return { status: "success", value: this.snapshot.gameStatus };
    }
    this._clock.startGame();
    const operation = this._beginOperation();
    try {
      const played = await this._playToEnd(operation, moveDelayMs);
      if (played.status !== "success") return played;
      const result = this.getSnapshot().gameStatus;
      if (result.status === "running") throw new Error("AI run ended without a terminal result.");
      return { status: "success", value: result };
    } finally {
      this._endOperation(operation);
    }
  }

  /** Plays every remaining move, pausing before each one when `moveDelayMs` is positive. */
  private async _playToEnd(operation: SessionOperation, moveDelayMs: number): Promise<OperationResult> {
    const next = moveDelayMs > 0 ? "ai-ready" : "ai-thinking";
    while (this._game.gameStatus.status === "running") {
      if (moveDelayMs > 0 && !(await this._pause(operation, moveDelayMs))) return { status: "aborted" };
      const result = await this._performStep(operation, next, false);
      if (!this._isCurrent(operation)) return { status: "aborted" };
      if (result.status !== "success") return result;
    }
    return { status: "success", value: undefined };
  }

  /** Waits in ai-ready while keeping the lock, so other actions stay busy; false when cancelled. */
  private async _pause(operation: SessionOperation, moveDelayMs: number): Promise<boolean> {
    if (this.snapshot.phase !== "ai-ready" && !this._publish(operation, "ai-ready")) return false;
    const paused = await operation.delay(moveDelayMs);
    return paused.status === "success" && this._isCurrent(operation);
  }

  /**
   * Calculates and applies one move. `next` is the phase published after a
   * nonterminal move; `release` frees the lock there (step) or keeps it (run).
   */
  private async _performStep(
    operation: SessionOperation,
    next: "ai-ready" | "ai-thinking",
    release: boolean,
  ): Promise<OperationResult> {
    const player = parsePlayerSymbol(this._game.currentPlayer);
    const strategy = this._strategies[player === "O" ? 0 : 1];
    const opponent = otherSymbol(player);

    if (!this._publish(operation, "ai-thinking")) return { status: "aborted" };
    this._emit("ai-thinking", { player });
    if (!this._isCurrent(operation)) return { status: "aborted" };
    const selected = await this._selectMove(operation, strategy, player, opponent);
    if (!this._isCurrent(operation)) return { status: "aborted" };
    if (selected.status !== "success") return selected;

    this._game.savePlayerMove(selected.value);
    if (!this._isCurrent(operation)) return { status: "aborted" };
    this._clock.recordAIMove(player, selected.calculationMs);
    const finished = this._game.gameStatus.status !== "running";
    if (!this._publish(operation, finished ? "finished" : next, finished || release)) return { status: "aborted" };
    this._emit("move", { player, position: selected.value, removed: this._game.removedCell });
    if (!this._isCurrent(operation)) return { status: "aborted" };
    if (finished) this._emit("finished", { result: this._game.gameStatus });
    else this._emit("turn", { player: this._game.currentPlayer });
    return this._outcome(operation);
  }
}

import type { GameTiming, SessionSnapshot } from "./types";
import type { PlayerSymbol } from "@/game/contracts";

/** Monotonic milliseconds; performance.now() exists in browsers and Node.js. */
function monotonicNow(): number {
  return globalThis.performance.now();
}

const ZERO: GameTiming = Object.freeze({
  gameTimeMs: 0,
  playerTimeMs: Object.freeze({ O: 0, X: 0 }),
});

/**
 * Measures a game when the timing option is on. Time is read at turn
 * boundaries, when an AI request starts and when turnElapsed() is queried;
 * nothing ticks in between. `current` is replaced only when a move or
 * an early end is recorded or the game is reset, so phase-only snapshots keep it. Timing requires undo
 * and pause to be off, so there are no paused intervals or removed moves to
 * account for.
 */
export class SessionClock {
  private _current: GameTiming | null;
  private _startedAt: number | null = null;
  private _lastMoveAt = 0;
  /** The active AI request; its signal identifies it, so a stale request cannot clear a newer one. */
  private _request: { readonly signal: AbortSignal; readonly startedAt: number } | null = null;

  constructor(enabled: boolean, private readonly _now: () => number = monotonicNow) {
    this._current = enabled ? ZERO : null;
  }

  /** The timing published in snapshots, or null when timing is off. */
  get current(): GameTiming | null {
    return this._current;
  }

  /** The current time of this clock, for timing an AI calculation. */
  now(): number {
    return this._now();
  }

  /** Forgets the measured game; restart() starts a new one. */
  reset(): void {
    if (this._current === null) return;
    this._startedAt = null;
    this._request = null;
    this._current = ZERO;
  }

  /** Records the start of an AI calculation; the current turn is timed from it. */
  beginAIRequest(signal: AbortSignal, startedAt: number): void {
    if (this._current === null) return;
    this._request = { signal, startedAt };
  }

  /**
   * Forgets the request with this signal; a newer request stays. An answered
   * request ends in recordAIMove() instead, so ai-thinking never reports 0
   * between the answer and the recorded move. In a timed game undo and pause
   * are off, so only restart(), which resets the clock, or dispose() can
   * supersede an answered move.
   */
  endAIRequest(signal: AbortSignal): void {
    if (this._request?.signal === signal) this._request = null;
  }

  /**
   * Time spent in the current turn so far, or null when timing is off. A human
   * turn, local or remote, counts from the previous move or the game start, an AI turn from the
   * start of its calculation. Other phases, and ai-thinking before the request
   * starts, report 0.
   */
  turnElapsed(phase: SessionSnapshot["phase"]): number | null {
    if (this._current === null) return null;
    if (phase === "human-turn" || phase === "remote-turn") {
      return this._startedAt === null ? 0 : this._now() - this._lastMoveAt;
    }
    if (phase === "ai-thinking" && this._request !== null) {
      return this._now() - this._request.startedAt;
    }
    return 0;
  }

  /** Starts the game clock and the first turn unless the game has started. */
  startGame(): void {
    if (this._current === null || this._startedAt !== null) return;
    this._startedAt = this._now();
    this._lastMoveAt = this._startedAt;
  }

  /** Adds a human move: its turn began with the game or the previous move. */
  recordHumanMove(player: PlayerSymbol): void {
    if (this._current === null) return;
    this.startGame();
    const now = this._now();
    this._record(player, now - this._lastMoveAt, now);
  }

  /** Adds an AI move that took `calculationMs` to calculate; its request ends here. */
  recordAIMove(player: PlayerSymbol, calculationMs: number): void {
    if (this._current === null) return;
    this._request = null;
    this.startGame();
    this._record(player, calculationMs, this._now());
  }

  /**
   * Adds the unfinished turn of `player`, whose turn it was when a forfeit or
   * agreed draw ended the game in `phase`; the forfeiting player can be the other one.
   */
  recordEarlyEnd(player: PlayerSymbol, phase: SessionSnapshot["phase"]): void {
    const elapsed = this.turnElapsed(phase);
    if (elapsed === null) return;
    this._request = null;
    this._record(player, elapsed, this._now());
  }

  private _record(player: PlayerSymbol, durationMs: number, now: number): void {
    if (this._current === null || this._startedAt === null) return;
    const { O, X } = this._current.playerTimeMs;
    this._lastMoveAt = now;
    this._current = Object.freeze({
      gameTimeMs: now - this._startedAt,
      playerTimeMs: Object.freeze(player === "O" ? { O: O + durationMs, X } : { O, X: X + durationMs }),
    });
  }
}

import type { GameTiming } from "./types";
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
 * Measures a game when the timing option is on. Time is read only at turn
 * boundaries, nothing ticks in between, and `current` is replaced only when a
 * move is recorded or the game is reset, so phase-only snapshots keep it.
 * Timing requires undo and pause to be off, so there are no paused intervals
 * or removed moves to account for.
 */
export class SessionClock {
  private _current: GameTiming | null;
  private _startedAt: number | null = null;
  private _lastMoveAt = 0;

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
    this._current = ZERO;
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

  /** Adds an AI move that took `calculationMs` to calculate. */
  recordAIMove(player: PlayerSymbol, calculationMs: number): void {
    if (this._current === null) return;
    this.startGame();
    this._record(player, calculationMs, this._now());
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

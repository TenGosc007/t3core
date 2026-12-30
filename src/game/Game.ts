import type { ForfeitReason, GameMove, UltimateState, VanishingState } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { PlayerSymbol, PlayerSymbols } from "@/game/types/Symbol.types";
import type { GameRules, GameStrategy } from "@/strategies";

import { EventEmitter } from "eventemitter3";

import { DEFAULT_GAME_SYMBOLS } from "@/constants/gameConstants";
import { otherSymbol } from "@/game/constants";
import {
  BackToMoveStatus,
  GameEvent,
  PlayerMoveStatus,
  type GameEventMap,
  type GameEventPayload,
  type GameOptions,
  type GameStatus,
  type IGame,
} from "@/game/types/Game.types";
import { resolveGameStrategy } from "@/strategies";

import { Board } from "./Board";
import { readVanishing } from "./vanishingState";

const NO_LINES: readonly (readonly number[])[] = Object.freeze([]);
const AGREED_DRAW: GameStatus = Object.freeze({ status: "draw", reason: "agreement" });

/**
 * Internal game state, rules and history used by sessions.
 *
 * Manages the board, current player, win/draw detection, move history, and
 * emits synchronous domain events. Sessions expose the complete lifecycle
 * snapshot used by the public TicTacToe facade and UI integrations.
 */
export class Game implements IGame {
  private _currentPlayer: PlayerSymbol = DEFAULT_GAME_SYMBOLS[0];
  private _gameStatus: GameStatus = { status: "running" };
  private _symbols: PlayerSymbols = DEFAULT_GAME_SYMBOLS;
  private _board: Board;
  private _strategy: GameStrategy;

  private _emitter = new EventEmitter<GameEventMap>();
  private _snapshot: GameEventPayload;
  private _moves: readonly GameMove[] | null = null;

  /**
   * Creates a new game instance.
   *
   * @param options - Optional configuration. Use `variant` to select a predefined
   *   game variant.
   * @throws {RangeError} When `variant` is unsupported. Propagated from
   *   {@link resolveGameStrategy}.
   */
  constructor(options: GameOptions = {}) {
    this._strategy = resolveGameStrategy(options);
    this._board = new Board(this._strategy.boardSize);
    this._snapshot = {
      board: this._board.fields,
      currentPlayer: this._currentPlayer,
      gameStatus: this._gameStatus,
    };
  }

  private _togglePlayer() {
    this._currentPlayer =
      this._currentPlayer === this._symbols[0]
        ? this._symbols[1]
        : this._symbols[0];
  }

  private _isBoardIndexValid(index: number) {
    return (
      Number.isInteger(index) && index >= 0 && index < this._board.fields.length
    );
  }

  private _isHistoryIndexValid(index: number) {
    return (
      Number.isInteger(index) &&
      index >= 0 &&
      index <= this._board.snapshotCount
    );
  }

  private _updateGameStatus() {
    const status = this._strategy.getStatus(this._board.fields, this.moves);
    if (status.status !== "running" || this._gameStatus.status !== "running") {
      this._gameStatus = status;
    }
  }

  /**
   * Recomputes the game status, refreshes the snapshot, and emits
   * `STATE_CHANGE`.
   */
  private _updateGameState() {
    this._moves = null;
    this._updateGameStatus();
    this._publishState();
  }

  /** Refreshes the snapshot from the current fields and emits `STATE_CHANGE`. */
  private _publishState() {
    this._snapshot = {
      board: this._board.fields,
      currentPlayer: this._currentPlayer,
      gameStatus: this._gameStatus,
    };
    this._emitter.emit(GameEvent.STATE_CHANGE, this._snapshot);
  }

  /**
   * Returns the cached domain snapshot until a successful move, history
   * restore or reset. UI consumers use the facade's full session snapshot.
   */
  get snapshot(): GameEventPayload {
    return this._snapshot;
  }

  /**
   * Returns the current player.
   * @returns The current player.
   */
  get currentPlayer(): PlayerSymbol {
    return this._currentPlayer;
  }

  /**
   * Returns the current game status.
   * @returns The current game status.
   */
  get gameStatus(): GameStatus {
    return this._gameStatus;
  }

  /**
   * Returns the current board state.
   * @returns The current board state.
   */
  get board(): BoardSnapshot {
    return this._board.fields;
  }

  /**
   * Returns the moves that produced the current position, oldest first.
   * The frozen array keeps its reference until a move, history restore or reset.
   * Moves retained after a history restore are excluded.
   */
  get moves(): readonly GameMove[] {
    this._moves ??= Object.freeze(this._board.positions.map((position, ply) => Object.freeze({
      player: ply % 2 === 0 ? this._symbols[0] : this._symbols[1],
      position,
    })));
    return this._moves;
  }

  /** The move that produced the current position, or null on an empty board. */
  get lastMove(): GameMove | null {
    const moves = this.moves;
    return moves[moves.length - 1] ?? null;
  }

  /**
   * Returns the number of moves retained in history, including future moves
   * after a history restore. Sessions count `moves` instead.
   */
  get movesCount() {
    return this._board.snapshotCount;
  }

  /**
   * Registers an event listener for the specified event.
   * @param event The event to listen for.
   * @param fn The function to call when the event is emitted.
   * @returns This Game instance for method chaining.
   */
  on<K extends keyof GameEventMap>(
    event: K,
    fn: (...args: GameEventMap[K]) => void,
  ): this {
    this._emitter.on(event, fn);
    return this;
  }

  /**
   * Removes an event listener for the specified event.
   * @param event The event to remove the listener from.
   * @param fn The function to remove.
   * @returns This Game instance for method chaining.
   */
  off<K extends keyof GameEventMap>(
    event: K,
    fn: (...args: GameEventMap[K]) => void,
  ): this {
    this._emitter.off(event, fn);
    return this;
  }

  /**
   * Checks if a field is already selected by a player.
   * @param index The index of the field to check.
   * @returns `true` if the field is selected, `false` otherwise.
   */
  isFieldSelectedByIndex(index: number) {
    return typeof this._board.getFieldByIndex(index) === "string";
  }

  /**
   * Saves the current player's move by 0-based index. On a variant with a
   * symbol limit the same move removes the player's oldest symbol once the
   * player has reached it.
   *
   * Emits {@link GameEvent.STATE_CHANGE} for an accepted move only.
   *
   * @param index The 0-based index of the field to mark.
   * @returns The status of the move.
   */
  savePlayerMove(index: number): PlayerMoveStatus {
    const status = this.validateMove(index);
    if (status !== PlayerMoveStatus.SUCCESS) return status;

    const oldest = this._strategy.getVanishing?.(this.moves)[this._currentPlayer] ?? null;
    this._board.setFieldByIndex(index, this._currentPlayer, oldest);
    this._togglePlayer();
    this._updateGameState();

    return PlayerMoveStatus.SUCCESS;
  }

  /**
   * Ends a running game: `player` loses without a completed line. The board and
   * moves stay; a history restore or reset derives the status from them again.
   *
   * Emits {@link GameEvent.STATE_CHANGE} unless the game has already ended.
   */
  forfeit(player: PlayerSymbol, reason: ForfeitReason): void {
    this._endWith(Object.freeze({ status: "win", winner: otherSymbol(player), reason, lines: NO_LINES }));
  }

  /** Ends a running game as a draw, with the same effects as {@link forfeit}. */
  agreeDraw(): void {
    this._endWith(AGREED_DRAW);
  }

  /** Replaces the running status with a result that the position does not show. */
  private _endWith(status: GameStatus) {
    if (this._gameStatus.status !== "running") return;
    this._gameStatus = status;
    this._publishState();
  }

  /** The same validation gate is used by human input and AI results. */
  validateMove(index: number): PlayerMoveStatus {
    if (!this._isBoardIndexValid(index)) return PlayerMoveStatus.INVALID_INDEX;
    if (this.isFieldSelectedByIndex(index)) return PlayerMoveStatus.ALREADY_SELECTED;
    if (this._gameStatus.status !== "running") return PlayerMoveStatus.GAME_NOT_RUNNING;
    return this._strategy.isLegalMove(this.board, index, this._currentPlayer, this.lastMove)
      ? PlayerMoveStatus.SUCCESS
      : PlayerMoveStatus.ILLEGAL_MOVE;
  }

  isLegalMove(index: number): boolean {
    return this.validateMove(index) === PlayerMoveStatus.SUCCESS;
  }

  getLegalMoves(): readonly number[] {
    return this._strategy.getLegalMoves(this.board, this._currentPlayer, this.lastMove);
  }

  get variant() { return this._strategy.descriptor; }
  get rules(): GameRules { return this._strategy; }
  /** A new object on every read; the session snapshot keeps one per position. */
  get ultimate(): UltimateState | null {
    const state = this._strategy.getUltimateState?.(this.board, this.lastMove) ?? null;
    // The rules read only the board, which does not show a forfeit or agreed draw: no small board is next then.
    if (state === null || state.activeBoard === null || this._gameStatus.status === "running") return state;
    return Object.freeze({ ...state, activeBoard: null });
  }

  /** A new object on every read; the session snapshot keeps one per position. */
  get vanishing(): VanishingState | null {
    return readVanishing(this._strategy, this._gameStatus, this.moves);
  }

  /** The cell that the last move emptied, or null when it removed no symbol. */
  get removedCell(): number | null {
    const last = this.lastMove;
    return last === null ? null : this._strategy.getVanishing?.(this.moves.slice(0, -1))[last.player] ?? null;
  }

  /**
   * Restores the game to a previous state by index.
   * @param index The index of the state to restore.
   */
  backToMove(index: number): BackToMoveStatus {
    if (!this._isHistoryIndexValid(index)) {
      return BackToMoveStatus.INVALID_HISTORY_INDEX;
    }

    const board = this._board;
    board.restoreBoardHistoryAt(index);
    this._currentPlayer = index % 2 === 0 ? this._symbols[0] : this._symbols[1];
    this._updateGameState();

    return BackToMoveStatus.SUCCESS;
  }

  /**
   * Resets the game to its initial state.
   *
   * Emits {@link GameEvent.STATE_CHANGE}.
   */
  reset() {
    this._currentPlayer = this._symbols[0];
    this._board.reset();
    this._updateGameState();
  }
}

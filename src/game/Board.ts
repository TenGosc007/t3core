import type {
  BoardField,
  BoardSnapshot,
  IBoard,
} from "@/game/types/Board.types";
import type { PlayerSymbol } from "@/game/types/Symbol.types";

import { getLastArrayItem } from "@/game/utils/getLastArrayItem";

const fillFields = (_: BoardField, idx: number) => idx + 1;

const BOARD_SIZE = 9;

/**
 * Mutable board implementation with built-in history/snapshot support.
 *
 * Exposes read-only snapshots via {@link fields} and records every mutation
 * so that previous states can be restored with {@link restoreBoardHistoryAt}.
 *
 * All index accessors validate their input and throw `RangeError`
 * on out-of-range or non-integer values. This guards the board's internal
 * invariants; callers that prefer status codes should validate at the `Game`
 * layer (e.g. via `PlayerMoveStatus.INVALID_INDEX`).
 */
export class Board implements IBoard {
  private readonly _size: number;
  private _snapshot: BoardSnapshot | null = null;
  private _boardSnapshots: BoardField[][];
  /** Cell index written by each recorded move; `_positions[i]` produced snapshot `i + 1`. */
  private _positions: number[] = [];
  private _currentFields: BoardField[];
  private _currentSnapshotIndex: number | null = null;

  constructor(size: number = BOARD_SIZE) {
    this._size = size;
    this._boardSnapshots = [new Array(this._size).fill(0).map(fillFields)];
    this._currentFields = getLastArrayItem(this._boardSnapshots);
  }

  private _isIndexValid(index: number) {
    return Number.isInteger(index) && index >= 0 && index < this._size;
  }

  private _isHistoryIndexValid(index: number) {
    return Number.isInteger(index) && index >= 0 && index <= this.snapshotCount;
  }

  /**
   * Returns a stable snapshot of the current board state.
   * The same array reference is returned on repeated calls until a field is
   * mutated, history is restored or the board is reset.
   * @returns A cached, frozen shallow copy of the board fields.
   */
  get fields(): BoardSnapshot {
    const snapshot = this._snapshot ?? Object.freeze([...this._currentFields]);
    this._snapshot = snapshot;
    return snapshot;
  }

  /**
   * Returns the number of recorded moves, excluding the initial empty position.
   */
  get snapshotCount() {
    return this._boardSnapshots.length - 1;
  }

  /**
   * Returns the cell indices of the moves that produced the current position,
   * oldest first. Moves retained after a history restore are excluded.
   */
  get positions(): readonly number[] {
    return this._positions.slice(0, this._currentSnapshotIndex ?? this._positions.length);
  }

  /**
   * Returns the value of a field by its index.
   * @param index The index of the field to get.
   * @returns The value of the field.
   * @throws {RangeError} When `index` is out of range or not an integer.
   */
  getFieldByIndex(index: number) {
    const field = this._currentFields[index];
    if (!this._isIndexValid(index) || field === undefined) {
      throw new RangeError(
        `index must be an integer in [0, ${this._size - 1}], got: ${index}`,
      );
    }
    return field;
  }


  /**
   * Sets a field's value by its index and updates the board history.
   * Invalidates the cached snapshot so the next `fields` access returns a new reference.
   * @param index The index of the field to set.
   * @param symbol The symbol to set.
   * @param cleared The index of a field the same move empties, or null.
   * @throws {RangeError} When `index` is out of range or not an integer.
   */
  setFieldByIndex(index: number, symbol: PlayerSymbol, cleared: number | null = null) {
    if (!this._isIndexValid(index)) {
      throw new RangeError(
        `index must be an integer in [0, ${this._size - 1}], got: ${index}`,
      );
    }

    const newFields = [...this._currentFields];
    if (cleared !== null) newFields[cleared] = fillFields(0, cleared);
    newFields[index] = symbol;

    if (this._currentSnapshotIndex != null) {
      this._boardSnapshots = this._boardSnapshots.slice(
        0,
        this._currentSnapshotIndex + 1,
      );
      this._positions = this._positions.slice(0, this._currentSnapshotIndex);
    }

    this._boardSnapshots.push(newFields);
    this._positions.push(index);
    this._currentFields = newFields;
    this._snapshot = null;
    this._currentSnapshotIndex = null;
  }

  /**
   * Restores the board to a historical state at the given index.
   * The current fields are updated to the snapshot at `index`, and future
   * moves will truncate history from this point. Invalidates the cached snapshot.
   * @param index The history index to restore (0-based).
   * @throws {RangeError} When `index` is out of range or not an integer.
   */
  restoreBoardHistoryAt(index: number) {
    const snapshot = this._boardSnapshots[index];
    if (!this._isHistoryIndexValid(index) || snapshot === undefined) {
      throw new RangeError(
        `history index must be an integer in [0, ${this.snapshotCount}], got: ${index}`,
      );
    }
    this._currentFields = snapshot;
    this._currentSnapshotIndex = index;
    this._snapshot = null;
  }

  /**
   * Resets the board to its initial state.
   * Invalidates the cached snapshot so the next `fields` access returns a new reference.
   */
  reset() {
    this._boardSnapshots = [new Array(this._size).fill(0).map(fillFields)];
    this._positions = [];
    this._currentFields = getLastArrayItem(this._boardSnapshots);
    this._snapshot = null;
    this._currentSnapshotIndex = null;
  }
}

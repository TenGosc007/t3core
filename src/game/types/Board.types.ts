import type { BoardField, BoardSnapshot, PlayerSymbol } from "../contracts";

export type { BoardField, BoardSnapshot } from "../contracts";

/** Internal board storage and history contract. */
export interface IBoard {
  /** Current board state as a frozen snapshot. */
  fields: BoardSnapshot;

  /** Number of stored snapshots in the board history (excluding the initial state). */
  snapshotCount: number;

  /**
   * Returns the value of the field at the given 0-based index.
   * @throws {RangeError} When `index` is out of range or not an integer.
   */
  getFieldByIndex: (index: number) => BoardField;

  /**
   * Sets the value of the field at the given 0-based index and records the move in history.
   * `cleared` is the index of a field that the same move empties, or null.
   * @throws {RangeError} When `index` is out of range or not an integer.
   */
  setFieldByIndex: (index: number, symbol: PlayerSymbol, cleared?: number | null) => void;

  /**
   * Restores the board to a historical snapshot at the given index.
   * @throws {RangeError} When `index` is out of range or not an integer.
   */
  restoreBoardHistoryAt: (index: number) => void;

  /** Resets the board to its initial empty state. */
  reset: () => void;
}

import type { MoveContext } from "@/ai/types";
import type { GameMove, PlayerSymbol, VariantDescriptor } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";

import { AI, EMPTY, getLineGeometry, LinePosition, OPPONENT, type Geometry, type Side } from "@/ai/engines/linePosition";

/** The moves that can stop the opponent from winning with the next move. */
export type Defense =
  /** The opponent has no winning move. */
  | { readonly kind: "none" }
  /** Only a symbol on this cell stops the opponent. */
  | { readonly kind: "block"; readonly cell: number }
  /** No legal move stops the opponent. */
  | { readonly kind: "lost" };

const NO_THREAT: Defense = Object.freeze({ kind: "none" });
const LOST: Defense = Object.freeze({ kind: "lost" });

/**
 * Mutable position of a game where a player keeps at most `markLimit` symbols.
 * It keeps each side's moves in order, so placing a symbol lifts the side's
 * oldest one and undoing the move puts it back.
 *
 * A symbol about to vanish counts for nothing its owner does next, so a line
 * that is one symbol short is a threat only without it. Its cell is
 * still occupied, though: when the opponent needs exactly that cell, the owner
 * cannot block it, and the move that lifts the symbol opens the line.
 */
export class VanishingPosition {
  readonly line: LinePosition;
  private readonly _geometry: Geometry;
  private readonly _limit: number;
  /** Cells each side has played, oldest first; the last `_limit` of them are on the board. */
  private readonly _aiMoves: number[] = [];
  private readonly _opponentMoves: number[] = [];
  /** Symbols of a line that needs one more. */
  private readonly _short: number;

  /**
   * @param moves - Every move that produced `board`; it decides which symbols vanish next.
   * @throws {TypeError} When `moves` does not lead to `board`.
   */
  constructor(
    board: BoardSnapshot, variant: VariantDescriptor, aiSymbol: PlayerSymbol, moves: readonly GameMove[],
  ) {
    if (variant.markLimit === null) throw new RangeError("No symbol vanishes on " + variant.id + ".");
    this._geometry = getLineGeometry(variant);
    this._limit = variant.markLimit;
    this._short = variant.winLength - 1;
    this.line = new LinePosition(this._geometry, board, aiSymbol);
    for (const { player, position } of moves) this._movesOf(player === aiSymbol ? AI : OPPONENT).push(position);
    if (!this._matches(AI) || !this._matches(OPPONENT) ||
        this.line.stones !== this._symbolCount(AI) + this._symbolCount(OPPONENT)) {
      throw new TypeError("The engine needs the moves that led to the board of " + variant.id + ".");
    }
  }

  private _movesOf(side: Side): number[] {
    return side === AI ? this._aiMoves : this._opponentMoves;
  }

  private _symbolCount(side: Side): number {
    return Math.min(this._limit, this._movesOf(side).length);
  }

  private _matches(side: Side): boolean {
    return this._movesOf(side).slice(-this._limit).every((cell) => this.line.cells[cell] === side);
  }

  /** The cell of the symbol that `side`'s next move removes, or -1 below the limit. */
  oldest(side: Side): number {
    const moves = this._movesOf(side);
    return moves[moves.length - this._limit] ?? -1;
  }

  /** Plays a move of `side`; returns whether it wins. */
  place(cell: number, side: Side): boolean {
    const oldest = this.oldest(side);
    if (oldest !== -1) this.line.remove(oldest, side);
    this._movesOf(side).push(cell);
    return this.line.place(cell, side);
  }

  /** Takes back the latest move of `side`. */
  undo(side: Side): void {
    const cell = this._movesOf(side).pop();
    if (cell === undefined) throw new Error("There is no move to take back.");
    this.line.remove(cell, side);
    const oldest = this.oldest(side);
    if (oldest !== -1) this.line.place(oldest, side);
  }

  /** The empty cell of a window that `side` completes with its next move, or -1. */
  private _completingCell(window: number, side: Side, oldest: number): number {
    const { line } = this;
    if (line.countOf(window, side) !== this._short || line.countOf(window, side === AI ? OPPONENT : AI) !== 0) return -1;
    let empty = -1;
    for (const cell of this._geometry.windows[window] ?? []) {
      if (cell === oldest) return -1;
      if (line.cells[cell] === EMPTY) empty = cell;
    }
    return empty;
  }

  /** The first cell other than `except` where `side`'s next move wins, or -1. */
  winningCell(side: Side, except = -1): number {
    if (this.line.threatsOf(side) === 0) return -1;
    const oldest = this.oldest(side);
    for (let window = 0; window < this._geometry.windows.length; window++) {
      const cell = this._completingCell(window, side, oldest);
      if (cell !== -1 && cell !== except) return cell;
    }
    return -1;
  }

  /** Whether `side`'s next move opens a line that the other side then completes. */
  private _opensLine(side: Side): boolean {
    const own = this.oldest(side);
    if (own === -1) return false;
    const other: Side = side === AI ? OPPONENT : AI;
    const vanishing = this.oldest(other);
    return (this._geometry.cellWindows[own] ?? []).some((window) =>
      this.line.countOf(window, other) === this._short && this.line.countOf(window, side) === 1 &&
      this._geometry.windows[window]?.includes(vanishing) !== true);
  }

  /** What `side`, the player to move without a winning move, must do about the opponent's next move. */
  defense(side: Side): Defense {
    if (this._opensLine(side)) return LOST;
    const other: Side = side === AI ? OPPONENT : AI;
    const cell = this.winningCell(other);
    if (cell === -1) return NO_THREAT;
    return this.winningCell(other, cell) === -1 ? { kind: "block", cell } : LOST;
  }

  /**
   * Empty cells worth playing, the most promising first. On 3x3 every cell is,
   * also on an empty board, where only some openings win.
   */
  candidates(radius: number): number[] {
    if (this.line.stones > 0 || radius < 2) return this.line.candidates(radius);
    return [...this.line.cells.keys()].sort((a, b) => this.line.priority(b) - this.line.priority(a) || a - b);
  }
}

/** The position of a calculation; without the moves the engine cannot tell which symbols vanish. */
export function createVanishingPosition(
  board: BoardSnapshot, variant: VariantDescriptor, { aiSymbol, moves = [] }: MoveContext,
): VanishingPosition {
  return new VanishingPosition(board, variant, aiSymbol, moves);
}

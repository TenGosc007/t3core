import type { VariantDescriptor } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { PlayerSymbol } from "@/game/types/Symbol.types";

import { createLineWindows } from "@/utils/lineWindows";

export const EMPTY = 0;
/** The side whose move is being chosen. */
export const AI = 1;
export const OPPONENT = 2;
export type Side = typeof AI | typeof OPPONENT;

/** Geometry shared by every calculation on one variant. */
export type Geometry = {
  readonly rows: number;
  readonly columns: number;
  readonly winLength: number;
  readonly windows: readonly (readonly number[])[];
  /** Indices of the windows through each cell. */
  readonly cellWindows: readonly (readonly number[])[];
  /** Cells next to each cell, in any direction. */
  readonly neighbors: readonly (readonly number[])[];
  /** Weight of an open window by the number of one player's symbols; grows tenfold per symbol. */
  readonly weights: readonly number[];
};

/** The up to eight cells around each cell of a board. */
function createNeighbors(rows: number, columns: number): readonly (readonly number[])[] {
  return Array.from({ length: rows * columns }, (_, cell) => {
    const row = Math.floor(cell / columns);
    const column = cell % columns;
    const neighbors: number[] = [];
    for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r++) {
      for (let c = Math.max(0, column - 1); c <= Math.min(columns - 1, column + 1); c++) {
        if (r !== row || c !== column) neighbors.push(r * columns + c);
      }
    }
    return neighbors;
  });
}

const geometries = new Map<string, Geometry>();

/** Windows and weights of a variant, built once per board shape. */
export function getLineGeometry(variant: VariantDescriptor): Geometry {
  const key = variant.rows + "x" + variant.columns + ":" + variant.winLength;
  let geometry = geometries.get(key);
  if (geometry === undefined) {
    const windows = createLineWindows(variant.rows, variant.columns, variant.winLength);
    const cellWindows: number[][] = Array.from({ length: variant.rows * variant.columns }, () => []);
    windows.forEach((window, index) => window.forEach((cell) => cellWindows[cell]?.push(index)));
    const weights = Array.from({ length: variant.winLength + 1 }, (_, count) => count === 0 ? 0 : 10 ** (count - 1));
    geometry = {
      rows: variant.rows, columns: variant.columns, winLength: variant.winLength, windows, cellWindows, weights,
      neighbors: createNeighbors(variant.rows, variant.columns),
    };
    geometries.set(key, geometry);
  }
  return geometry;
}

/**
 * Mutable position shared by the alpha-beta and MCTS engines. Window counts, the heuristic total, the windows
 * still open to each side and each side's one-short windows are updated
 * incrementally by place/remove, so scoring a position is cheap.
 */
export class LinePosition {
  readonly cells: Uint8Array;
  /** Sum of window values from the AI's point of view. */
  score = 0;
  stones = 0;
  /** Symbols next to each cell. */
  private readonly _nearby: Uint8Array;
  /** Symbols of each side in every window. */
  private readonly _aiCounts: Uint8Array;
  private readonly _opponentCounts: Uint8Array;
  /** Windows without an opposing symbol. */
  private _openToAI: number;
  private _openToOpponent: number;
  /** Windows one symbol short of a win, without an opposing symbol. */
  private _aiThreats = 0;
  private _opponentThreats = 0;

  constructor(private readonly _geometry: Geometry, board: BoardSnapshot, aiSymbol: PlayerSymbol) {
    const windowCount = _geometry.windows.length;
    this.cells = new Uint8Array(board.length);
    this._nearby = new Uint8Array(board.length);
    this._aiCounts = new Uint8Array(windowCount);
    this._opponentCounts = new Uint8Array(windowCount);
    this._openToAI = windowCount;
    this._openToOpponent = windowCount;
    board.forEach((field, cell) => {
      if (typeof field === "string") this.place(cell, field === aiSymbol ? AI : OPPONENT);
    });
  }

  /** Adds (sign 1) or removes (sign -1) one window's contribution to every running total. */
  private _tally(window: number, sign: number): void {
    const own = this._aiCounts[window] ?? 0;
    const other = this._opponentCounts[window] ?? 0;
    const { weights, winLength } = this._geometry;
    if (other === 0) {
      this._openToAI += sign;
      this.score += sign * (weights[own] ?? 0);
      if (own === winLength - 1) this._aiThreats += sign;
    }
    if (own === 0) {
      this._openToOpponent += sign;
      this.score -= sign * (weights[other] ?? 0);
      if (other === winLength - 1) this._opponentThreats += sign;
    }
  }

  /** Places (change 1) or removes (change -1) a symbol; returns whether a window is now complete. */
  private _update(cell: number, side: Side, change: number): boolean {
    const counts = side === AI ? this._aiCounts : this._opponentCounts;
    let won = false;
    this.cells[cell] = change > 0 ? side : EMPTY;
    this.stones += change;
    for (const neighbor of this._geometry.neighbors[cell] ?? []) {
      this._nearby[neighbor] = (this._nearby[neighbor] ?? 0) + change;
    }
    for (const window of this._geometry.cellWindows[cell] ?? []) {
      this._tally(window, -1);
      const count = (counts[window] ?? 0) + change;
      counts[window] = count;
      if (count === this._geometry.winLength) won = true;
      this._tally(window, 1);
    }
    return won;
  }

  place(cell: number, side: Side): boolean {
    return this._update(cell, side, 1);
  }

  remove(cell: number, side: Side): void {
    this._update(cell, side, -1);
  }

  /**
   * Whether nobody can complete a window any more, by the variants' early-draw
   * rule: a window counts only while its empty cells fit its owner's remaining
   * moves. With at least two moves per window cell left, any open window fits.
   */
  isDrawn(toMove: Side): boolean {
    if (this._openToAI === 0 && this._openToOpponent === 0) return true;
    const { winLength } = this._geometry;
    const empty = this.cells.length - this.stones;
    if (empty >= 2 * winLength) return false;
    const aiMoves = toMove === AI ? Math.ceil(empty / 2) : Math.floor(empty / 2);
    const opponentMoves = empty - aiMoves;
    for (let window = 0; window < this._aiCounts.length; window++) {
      const own = this._aiCounts[window] ?? 0;
      const other = this._opponentCounts[window] ?? 0;
      if (other === 0 && winLength - own <= aiMoves) return false;
      if (own === 0 && winLength - other <= opponentMoves) return false;
    }
    return true;
  }

  /** Symbols of `side` in a window. */
  countOf(window: number, side: Side): number {
    return (side === AI ? this._aiCounts : this._opponentCounts)[window] ?? 0;
  }

  threatsOf(side: Side): number {
    return side === AI ? this._aiThreats : this._opponentThreats;
  }

  /** Whether `side`'s one-short windows need at least two different cells, so one block cannot stop them. */
  hasDoubleThreat(side: Side): boolean {
    if (this.threatsOf(side) < 2) return false;
    const [own, other] = side === AI ? [this._aiCounts, this._opponentCounts] : [this._opponentCounts, this._aiCounts];
    const short = this._geometry.winLength - 1;
    let first = -1;
    for (let window = 0; window < own.length; window++) {
      if (own[window] !== short || other[window] !== 0) continue;
      const cell = this._emptyCell(window);
      if (first === -1) first = cell;
      else if (cell !== first) return true;
    }
    return false;
  }

  /** The empty cell that completes one of `side`'s one-short windows, or -1 when there is none. */
  threatCell(side: Side): number {
    if (this.threatsOf(side) === 0) return -1;
    const [own, other] = side === AI ? [this._aiCounts, this._opponentCounts] : [this._opponentCounts, this._aiCounts];
    const short = this._geometry.winLength - 1;
    // An index loop: this scan of every window runs for most moves of a playout.
    for (let window = 0; window < own.length; window++) {
      if (own[window] === short && other[window] === 0) return this._emptyCell(window);
    }
    return -1;
  }

  /** The first empty cell of a window, or -1 when it is full. */
  private _emptyCell(window: number): number {
    return this._geometry.windows[window]?.find((cell) => this.cells[cell] === EMPTY) ?? -1;
  }

  /**
   * Empty cells within `radius` of an occupied cell, the most promising first.
   * On an empty board, the center.
   */
  candidates(radius: number): number[] {
    const { rows, columns } = this._geometry;
    if (this.stones === 0) return [Math.floor(rows / 2) * columns + Math.floor(columns / 2)];
    const scored: { cell: number; priority: number }[] = [];
    for (let cell = 0; cell < this.cells.length; cell++) {
      if (this.cells[cell] === EMPTY && this.hasNeighbor(cell, radius)) {
        scored.push({ cell, priority: this.priority(cell) });
      }
    }
    scored.sort((a, b) => b.priority - a.priority || a.cell - b.cell);
    return scored.map(({ cell }) => cell);
  }

  /** The weight a symbol on `cell` would add to the windows it attacks and defends. */
  priority(cell: number): number {
    const { cellWindows, weights } = this._geometry;
    let priority = 0;
    for (const window of cellWindows[cell] ?? []) {
      const own = this._aiCounts[window] ?? 0;
      const other = this._opponentCounts[window] ?? 0;
      if (other === 0) priority += weights[own + 1] ?? 0;
      if (own === 0) priority += weights[other + 1] ?? 0;
    }
    return priority;
  }

  /** Whether an occupied cell lies within `radius` cells of `cell`. */
  hasNeighbor(cell: number, radius: number): boolean {
    if (radius === 1) return this._nearby[cell] !== 0;
    const { rows, columns } = this._geometry;
    const row = Math.floor(cell / columns);
    const column = cell % columns;
    for (let r = Math.max(0, row - radius); r <= Math.min(rows - 1, row + radius); r++) {
      for (let c = Math.max(0, column - radius); c <= Math.min(columns - 1, column + radius); c++) {
        if (this.cells[r * columns + c] !== EMPTY) return true;
      }
    }
    return false;
  }
}

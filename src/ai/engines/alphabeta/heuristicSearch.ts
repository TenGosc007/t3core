import type { VariantDescriptor } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { PlayerSymbol } from "@/game/types/Symbol.types";

import { createLineWindows } from "@/utils/lineWindows";

/** Search settings of one level on a board too large for a full search. */
export type HeuristicSettings = {
  /** Plies searched, counting the AI's own move; deeper positions are scored by the heuristic. */
  readonly maxDepth: number;
  /** Probability of a random move near the existing symbols instead of a searched one. */
  readonly mistakeRate: number;
  /** true picks the first of equally scored moves by move order; false picks one at random. */
  readonly deterministicTieBreak: boolean;
  /** Field of view: only empty cells within this many cells of an occupied one are searched. */
  readonly radius: number;
  /**
   * Whether scored positions also read threats: a line one symbol short wins
   * for the player to move, and two such lines of the waiting player cannot both be blocked.
   */
  readonly threats: boolean;
};

/** Far above any heuristic total, so a found win or loss always dominates. */
const WIN_SCORE = 1_000_000_000;
const EMPTY = 0;
const AI = 1;
const OPPONENT = 2;
type Side = typeof AI | typeof OPPONENT;

/** Geometry shared by every calculation on one variant. */
type Geometry = {
  readonly rows: number;
  readonly columns: number;
  readonly winLength: number;
  readonly windows: readonly (readonly number[])[];
  /** Indices of the windows through each cell. */
  readonly cellWindows: readonly (readonly number[])[];
  /** Weight of an open window by the number of one player's symbols; grows tenfold per symbol. */
  readonly weights: readonly number[];
};

const geometries = new Map<string, Geometry>();

function getGeometry(variant: VariantDescriptor): Geometry {
  const key = variant.rows + "x" + variant.columns + ":" + variant.winLength;
  let geometry = geometries.get(key);
  if (geometry === undefined) {
    const windows = createLineWindows(variant.rows, variant.columns, variant.winLength);
    const cellWindows: number[][] = Array.from({ length: variant.rows * variant.columns }, () => []);
    windows.forEach((window, index) => window.forEach((cell) => cellWindows[cell]?.push(index)));
    const weights = Array.from({ length: variant.winLength + 1 }, (_, count) => count === 0 ? 0 : 10 ** (count - 1));
    geometry = { rows: variant.rows, columns: variant.columns, winLength: variant.winLength, windows, cellWindows, weights };
    geometries.set(key, geometry);
  }
  return geometry;
}

/**
 * Mutable search position. Window counts, the heuristic total, the windows
 * still open to each side and each side's one-short windows are updated
 * incrementally by place/remove, so scoring a position is cheap.
 */
class SearchPosition {
  readonly cells: Uint8Array;
  /** Sum of window values from the AI's point of view. */
  score = 0;
  stones = 0;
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

  threatsOf(side: Side): number {
    return side === AI ? this._aiThreats : this._opponentThreats;
  }

  /** Whether `side`'s one-short windows need at least two different cells, so one block cannot stop them. */
  hasDoubleThreat(side: Side): boolean {
    if (this.threatsOf(side) < 2) return false;
    const [own, other] = side === AI ? [this._aiCounts, this._opponentCounts] : [this._opponentCounts, this._aiCounts];
    let first = -1;
    for (const [index, window] of this._geometry.windows.entries()) {
      if (own[index] !== this._geometry.winLength - 1 || other[index] !== 0) continue;
      const cell = window.find((candidate) => this.cells[candidate] === EMPTY) ?? -1;
      if (first === -1) first = cell;
      else if (cell !== first) return true;
    }
    return false;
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
      if (this.cells[cell] === EMPTY && this._hasNeighbor(cell, radius)) {
        scored.push({ cell, priority: this._priority(cell) });
      }
    }
    scored.sort((a, b) => b.priority - a.priority || a.cell - b.cell);
    return scored.map(({ cell }) => cell);
  }

  /** The weight a symbol on `cell` would add to the windows it attacks and defends. */
  private _priority(cell: number): number {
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

  private _hasNeighbor(cell: number, radius: number): boolean {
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

/** Score of a win by `side` reached `depth` plies after the AI's root move was placed. */
function winFor(side: Side, depth: number): number {
  return side === AI ? WIN_SCORE - depth : depth - WIN_SCORE;
}

/**
 * Scores a position at the depth limit. With threats, the player to move
 * completes a one-short line with this ply, and otherwise loses to a double
 * threat one ply later; both are scored as wins found by the search.
 */
function evaluate(position: SearchPosition, settings: HeuristicSettings, depth: number, toMove: Side): number {
  if (settings.threats) {
    const waiting: Side = toMove === AI ? OPPONENT : AI;
    if (position.threatsOf(toMove) > 0) return winFor(toMove, depth);
    if (position.hasDoubleThreat(waiting)) return winFor(waiting, depth + 1);
  }
  return position.score;
}

/**
 * Negamax alpha-beta below the root, scored for `side`, the player to move.
 * `depth` counts plies already placed, starting at 1 after the AI's root move.
 */
function search(
  position: SearchPosition, settings: HeuristicSettings,
  depth: number, alpha: number, beta: number, side: Side,
): number {
  if (position.stones === position.cells.length || position.isDrawn(side)) return 0;
  const sign = side === AI ? 1 : -1;
  if (depth >= settings.maxDepth) return sign * evaluate(position, settings, depth, side);
  const next: Side = side === AI ? OPPONENT : AI;
  let best = -Infinity;
  for (const cell of position.candidates(settings.radius)) {
    const won = position.place(cell, side);
    const score = won ? WIN_SCORE - depth : -search(position, settings, depth + 1, -beta, -alpha, next);
    position.remove(cell, side);
    best = Math.max(best, score);
    alpha = Math.max(alpha, best);
    if (alpha >= beta) break;
  }
  return best;
}

/**
 * Chooses a move on an n-in-a-row board with depth-limited alpha-beta and a
 * line heuristic. Difficulty comes from the search depth, the field of view,
 * threat reading and the mistake rate; a mistake is a random move next to the
 * existing symbols, so it still looks plausible.
 * @param board - Frozen position with at least one empty cell; it is copied, never mutated.
 * @param rng - Random source for mistakes and tie-breaks.
 * @returns A legal zero-based cell index.
 */
export function chooseHeuristicMove(
  board: BoardSnapshot,
  variant: VariantDescriptor,
  aiSymbol: PlayerSymbol,
  settings: HeuristicSettings,
  rng: () => number,
): number {
  const position = new SearchPosition(getGeometry(variant), board, aiSymbol);
  const candidates = position.candidates(settings.radius);
  if (rng() < settings.mistakeRate) {
    const nearby = position.candidates(1);
    return nearby[Math.floor(rng() * nearby.length)] ?? candidates[0] ?? -1;
  }

  let bestScore = -Infinity;
  let bestCells: number[] = [];
  for (const cell of candidates) {
    const won = position.place(cell, AI);
    // Scores are integers, so a window just below the best keeps ties exact
    // while still pruning moves that cannot reach it.
    const alpha = bestScore === -Infinity ? -Infinity : bestScore - 1;
    const score = won ? winFor(AI, 1) : -search(position, settings, 1, -Infinity, -alpha, OPPONENT);
    position.remove(cell, AI);
    if (score > bestScore) {
      bestScore = score;
      bestCells = [cell];
    } else if (score === bestScore) {
      bestCells.push(cell);
    }
  }
  const index = bestCells.length === 1 || settings.deterministicTieBreak
    ? 0
    : Math.floor(rng() * bestCells.length);
  return bestCells[index] ?? -1;
}

import type { GameMove } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { PlayerSymbol } from "@/game/types/Symbol.types";

import { WINNING_COMBINATIONS_3X3 } from "@/strategies/variants/classic3x3";
import { requireLastMove } from "@/strategies/variants/ultimate";
import { SMALL_BOARD_CELLS, smallBoardOf, smallCellOf } from "@/strategies/variants/ultimateBoard";

import { AI, OPPONENT, type Side } from "./linePosition";

/** Nine cells of a 3x3 board as bits: bit `n` is the cell `n`. */
const FULL = 0b111_111_111;
const LINES: readonly number[] = WINNING_COMBINATIONS_3X3.map((line) => line.reduce((mask, cell) => mask | 1 << cell, 0));
/** Number of bits in every mask, and whether the mask holds a line. */
const COUNT = Uint8Array.from({ length: FULL + 1 }, (_, mask) => [...mask.toString(2)].filter((bit) => bit === "1").length);
const HAS_LINE = Uint8Array.from({ length: FULL + 1 }, (_, mask) => LINES.some((line) => (mask & line) === line) ? 1 : 0);

/** The last move allows every open small board. */
const ANY = -1;

/** Value of a line of a small board by one player's symbols, without an opposing one. */
const CELL_WEIGHTS = [0, 2, 10] as const;
/** Value of a line of small boards by the boards one player has won, while the others can still be won. */
const BOARD_WEIGHTS = [0, 50, 200] as const;
/** Value of choosing the small board freely. */
const FREE_CHOICE = 20;
/** Move ordering: the lines a move attacks and defends, and what it gives the opponent. */
const ATTACK = [1, 4, 40] as const;
const DEFENSE = [1, 3, 20] as const;
const GIVES_FREE_CHOICE = 15;
const GIVES_SMALL_WIN = 12;

const other = (side: Side): Side => (side === AI ? OPPONENT : AI);
const count = (mask: number): number => COUNT[mask] ?? 0;
const hasLine = (mask: number): boolean => HAS_LINE[mask] === 1;

/** The sum of `weights` over the lines without a symbol in `theirs`, by the symbols in `own`. */
function sumOpenLines(own: number, theirs: number, weights: readonly number[], through = FULL): number {
  let sum = 0;
  for (const line of LINES) {
    if ((line & theirs) === 0 && (line & through) !== 0) sum += weights[count(line & own)] ?? 0;
  }
  return sum;
}

/** The first cell that completes a line of `own`, or -1. */
function completingCell(own: number, theirs: number): number {
  for (let cell = 0; cell < 9; cell++) {
    if (((own | theirs) & 1 << cell) === 0 && hasLine(own | 1 << cell)) return cell;
  }
  return -1;
}

/** The symbols of one player: a mask per small board and the mask of small boards won. */
type Player = { readonly cells: Uint16Array; won: number };

/**
 * Mutable ultimate-9x9 position shared by the alpha-beta and MCTS engines. It
 * applies the rules of `ultimateStrategy` on bit masks; tests compare the two.
 * Moves must be removed in the reverse order of placing them.
 */
export class UltimatePosition {
  private readonly _ai: Player = { cells: new Uint16Array(9), won: 0 };
  private readonly _opponent: Player = { cells: new Uint16Array(9), won: 0 };
  /** Small boards that are won or full. */
  private _closed = 0;
  /** The small board the next move must go to, or ANY. */
  private _active: number = ANY;
  /** The value of `_active` before every placed move. */
  private readonly _previous: number[] = [];
  /** Scratch space of `_value`: how much each small board counts. */
  private readonly _factors = new Uint8Array(9);

  /** @throws {TypeError} When the board holds a symbol and `lastMove` is missing. */
  constructor(board: BoardSnapshot, aiSymbol: PlayerSymbol, lastMove: GameMove | null | undefined) {
    const last = requireLastMove(board, lastMove);
    board.forEach((field, cell) => {
      if (typeof field === "string") this.place(cell, field === aiSymbol ? AI : OPPONENT);
    });
    this._active = last === null ? ANY : this._directed(smallCellOf(last.position));
    this._previous.length = 0;
  }

  private _player(side: Side): Player {
    return side === AI ? this._ai : this._opponent;
  }

  private _directed(board: number): number {
    return (this._closed & 1 << board) === 0 ? board : ANY;
  }

  /** Occupied cells of a small board. */
  private _occupied(board: number): number {
    return (this._ai.cells[board] ?? 0) | (this._opponent.cells[board] ?? 0);
  }

  /** Whether the next move may go to `board`. */
  private _isInPlay(board: number): boolean {
    return this._active === ANY ? (this._closed & 1 << board) === 0 : this._active === board;
  }

  /** Places a symbol; returns whether it wins the game. */
  place(cell: number, side: Side): boolean {
    const board = smallBoardOf(cell);
    const player = this._player(side);
    const own = (player.cells[board] ?? 0) | 1 << smallCellOf(cell);
    player.cells[board] = own;
    if (hasLine(own)) {
      player.won |= 1 << board;
      this._closed |= 1 << board;
    } else if (this._occupied(board) === FULL) {
      this._closed |= 1 << board;
    }
    this._previous.push(this._active);
    this._active = this._directed(smallCellOf(cell));
    return hasLine(player.won);
  }

  /** Takes back the latest move. */
  remove(cell: number, side: Side): void {
    const board = smallBoardOf(cell);
    const player = this._player(side);
    // A small board accepts no moves once it is closed, so the move being removed closed it, if anything did.
    player.cells[board] = (player.cells[board] ?? 0) & ~(1 << smallCellOf(cell));
    player.won &= ~(1 << board);
    this._closed &= ~(1 << board);
    this._active = this._previous.pop() ?? ANY;
  }

  /** The small boards `side` has won or can still win. */
  private _winnable(side: Side): number {
    const theirs = this._player(other(side)).cells;
    let winnable = this._player(side).won;
    for (let board = 0; board < 9; board++) {
      if ((this._closed & 1 << board) === 0 && hasLine(FULL & ~(theirs[board] ?? 0))) winnable |= 1 << board;
    }
    return winnable;
  }

  /** Whether nobody can win three small boards in a line any more. */
  isDrawn(): boolean {
    return !hasLine(this._winnable(AI)) && !hasLine(this._winnable(OPPONENT));
  }

  /** A legal move that wins the game for `side`, or -1. */
  winningMove(side: Side): number {
    const { cells, won } = this._player(side);
    if (count(won) < 2) return -1;
    const theirs = this._player(other(side)).cells;
    for (let board = 0; board < 9; board++) {
      if (!this._isInPlay(board) || !hasLine(won | 1 << board)) continue;
      const cell = completingCell(cells[board] ?? 0, theirs[board] ?? 0);
      if (cell !== -1) return SMALL_BOARD_CELLS[board]?.[cell] ?? -1;
    }
    return -1;
  }

  /** Every legal move in ascending order. */
  legalMoves(): number[] {
    const moves: number[] = [];
    for (let board = 0; board < 9; board++) {
      if (!this._isInPlay(board)) continue;
      const occupied = this._occupied(board);
      SMALL_BOARD_CELLS[board]?.forEach((cell, index) => {
        if ((occupied & 1 << index) === 0) moves.push(cell);
      });
    }
    return moves.sort((a, b) => a - b);
  }

  /** Every legal move, the most promising for `side` first. */
  orderedMoves(side: Side): number[] {
    return this.legalMoves()
      .map((cell) => ({ cell, priority: this.priority(cell, side) }))
      .sort((a, b) => b.priority - a.priority || a.cell - b.cell)
      .map(({ cell }) => cell);
  }

  /** A legal move chosen uniformly. */
  randomMove(rng: () => number): number {
    let total = 0;
    for (let board = 0; board < 9; board++) if (this._isInPlay(board)) total += 9 - count(this._occupied(board));
    let skip = Math.floor(rng() * total);
    for (let board = 0; board < 9; board++) {
      if (!this._isInPlay(board)) continue;
      const occupied = this._occupied(board);
      const empty = 9 - count(occupied);
      if (skip >= empty) {
        skip -= empty;
        continue;
      }
      for (let cell = 0; cell < 9; cell++) {
        if ((occupied & 1 << cell) === 0 && skip-- === 0) return SMALL_BOARD_CELLS[board]?.[cell] ?? -1;
      }
    }
    return -1;
  }

  /** How promising a legal move of `side` looks: its lines in the small board and where it sends the opponent. */
  priority(cell: number, side: Side): number {
    const board = smallBoardOf(cell);
    const target = smallCellOf(cell);
    const bit = 1 << target;
    const own = this._player(side).cells;
    const theirs = this._player(other(side)).cells;
    const mine = own[board] ?? 0;
    const opposing = theirs[board] ?? 0;
    const priority = sumOpenLines(mine, opposing, ATTACK, bit) + sumOpenLines(opposing, mine, DEFENSE, bit);
    const closes = target === board && (hasLine(mine | bit) || (mine | opposing | bit) === FULL);
    if (closes || (this._closed & bit) !== 0) return priority - GIVES_FREE_CHOICE;
    const blocked = (own[target] ?? 0) | (target === board ? bit : 0);
    return completingCell(theirs[target] ?? 0, blocked) === -1 ? priority : priority - GIVES_SMALL_WIN;
  }

  /** Raises how much each of `boards` counts. */
  private _addFactor(boards: number, factor: number): void {
    for (let board = 0; board < 9; board++) {
      if ((boards & 1 << board) !== 0) this._factors[board] = (this._factors[board] ?? 0) + factor;
    }
  }

  /** The value of the lines of small boards that `side` can still win. */
  private _value(side: Side): number {
    const { cells, won } = this._player(side);
    const theirs = this._player(other(side)).cells;
    const winnable = this._winnable(side);
    let value = 0;
    this._factors.fill(0);
    for (const line of LINES) {
      if ((line & winnable) !== line) continue;
      const wins = count(line & won);
      value += BOARD_WEIGHTS[wins] ?? 0;
      this._addFactor(line & ~won, wins + 1);
    }
    // A small board is part of up to four lines, so its own lines are counted once and multiplied.
    for (let board = 0; board < 9; board++) {
      const factor = this._factors[board] ?? 0;
      if (factor !== 0) value += factor * sumOpenLines(cells[board] ?? 0, theirs[board] ?? 0, CELL_WEIGHTS);
    }
    return value;
  }

  /** The heuristic value for `side`, the player to move. An integer. */
  score(side: Side): number {
    return this._value(side) - this._value(other(side)) + (this._active === ANY ? FREE_CHOICE : 0);
  }
}

import type { Side } from "@/ai/engines/linePosition";

/**
 * The game a Monte Carlo tree search plays on a private position. Each
 * implementation decides which moves are worth trying; the tree is shared.
 */
export interface SearchGame {
  /** Moves the tree considers for `side`, the most promising first. A new array. */
  treeMoves(side: Side): number[];
  /** One move of a playout. */
  playoutMove(side: Side): number;
  /** Plays a move; returns whether it wins the game. */
  place(cell: number, side: Side): boolean;
  /** Takes back the latest move. */
  remove(cell: number, side: Side): void;
  /** Whether nobody can win any more, with `side` to move. */
  isDrawn(side: Side): boolean;
  /** The expected result for the AI, from 0 to 1, when a playout stops at its length limit. */
  estimate(): number;
}

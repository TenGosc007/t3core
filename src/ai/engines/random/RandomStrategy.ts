import type { MoveContext, MoveStrategy } from "@/ai/types";
import type { BoardSnapshot } from "@/game/types/Board.types";

import { mulberry32, pickRandom } from "@/ai/rng";
import { MoveStrategyError } from "@/ai/types";

/**
 * Simplest possible {@link MoveStrategy}: picks a random legal field.
 *
 * No difficulty levels, no board analysis, no blocking. The only guarantee is
 * that the returned index is a legal field. Useful as a baseline
 * opponent for tests, demos, and difficulty benchmarks (hard vs random →
 * winrate).
 *
 * The RNG is created once per instance (persistent), so a given `seed`
 * produces a reproducible sequence of moves across a whole game — not the
 * same move every turn.
 */
export class RandomStrategy implements MoveStrategy {
  private readonly _rng: () => number;

  constructor(options: { seed?: number } = {}) {
    this._rng =
      options.seed !== undefined ? mulberry32(options.seed) : Math.random;
  }

  async calculateMove(
    board: BoardSnapshot,
    context: MoveContext,
  ): Promise<number> {
    const { rules, aiSymbol, lastMove } = context;
    const legalIndices = rules === undefined
      ? board.flatMap((field, index) => typeof field === "string" ? [] : [index])
      : rules.getLegalMoves(board, aiSymbol, lastMove);

    if (legalIndices.length === 0) {
      throw new MoveStrategyError(
        "no_legal_moves",
        "RandomStrategy: no legal moves available (board is full).",
      );
    }

    return pickRandom(legalIndices, this._rng);
  }
}

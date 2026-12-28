import type { AlphaBetaSettings } from "./config";
import type { UltimatePosition } from "@/ai/engines/ultimatePosition";

import { AI, OPPONENT, type Side } from "@/ai/engines/linePosition";
import { pickRandom } from "@/ai/rng";

import { pickBestMove, WIN_SCORE } from "./rootMoves";

/**
 * Negamax alpha-beta below the root, scored for `side`, the player to move.
 * `depth` counts plies already placed, starting at 1 after the AI's root move.
 * A one-short line of small boards decides nothing by itself, because the
 * opponent may never send `side` there; only a legal winning move does.
 */
function search(
  position: UltimatePosition, maxDepth: number, depth: number, alpha: number, beta: number, side: Side,
): number {
  if (position.isDrawn()) return 0;
  if (position.winningMove(side) !== -1) return WIN_SCORE - depth;
  if (depth >= maxDepth) return position.score(side);
  const next: Side = side === AI ? OPPONENT : AI;
  let best = -Infinity;
  for (const cell of position.orderedMoves(side)) {
    position.place(cell, side);
    best = Math.max(best, -search(position, maxDepth, depth + 1, -beta, -alpha, next));
    position.remove(cell, side);
    alpha = Math.max(alpha, best);
    if (alpha >= beta) break;
  }
  return best;
}

/**
 * Chooses a move on ultimate-9x9 with depth-limited alpha-beta. Positions at
 * the depth limit are scored by the lines of small boards each player can
 * still win. A mistake is a random legal move.
 * @param position - A running position with the AI to move; restored before returning.
 * @param rng - Random source for mistakes and tie-breaks.
 * @returns A legal zero-based cell index.
 */
export function chooseUltimateMove(position: UltimatePosition, settings: AlphaBetaSettings, rng: () => number): number {
  if (rng() < settings.mistakeRate) return pickRandom(position.legalMoves(), rng);
  return pickBestMove(position.orderedMoves(AI), (cell, alpha) => {
    const won = position.place(cell, AI);
    const score = won ? WIN_SCORE - 1 : -search(position, settings.maxDepth, 1, -Infinity, -alpha, OPPONENT);
    position.remove(cell, AI);
    return score;
  }, settings.deterministicTieBreak, rng);
}

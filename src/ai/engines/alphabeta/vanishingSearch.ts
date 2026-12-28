import type { HeuristicSettings } from "./heuristicSearch";
import type { VanishingPosition } from "@/ai/engines/vanishingPosition";

import { AI, OPPONENT, type Side } from "@/ai/engines/linePosition";
import { pickRandom } from "@/ai/rng";

import { pickBestMove, WIN_SCORE } from "./rootMoves";

/**
 * What the next two plies decide for `side`, the player to move: the score when
 * one player wins by force, otherwise the moves to search. Only a forced block is
 * searched when there is one, because any other move loses.
 */
function readThreats(position: VanishingPosition, depth: number, side: Side): number | readonly number[] | null {
  if (position.winningCell(side) !== -1) return WIN_SCORE - depth;
  const defense = position.defense(side);
  if (defense.kind === "lost") return depth + 1 - WIN_SCORE;
  return defense.kind === "block" ? [defense.cell] : null;
}

/**
 * Negamax alpha-beta below the root, scored for `side`, the player to move.
 * `depth` counts plies already placed, starting at 1 after the AI's root move.
 * With `threats`, the search sees two plies beyond the depth limit.
 */
function search(
  position: VanishingPosition, settings: HeuristicSettings, depth: number, alpha: number, beta: number, side: Side,
): number {
  const forced = settings.threats ? readThreats(position, depth, side) : null;
  if (typeof forced === "number") return forced;
  if (depth >= settings.maxDepth) return side === AI ? position.line.score : -position.line.score;
  const next: Side = side === AI ? OPPONENT : AI;
  let best = -Infinity;
  for (const cell of forced ?? position.candidates(settings.radius)) {
    const won = position.place(cell, side);
    const score = won ? WIN_SCORE - depth : -search(position, settings, depth + 1, -beta, -alpha, next);
    position.undo(side);
    best = Math.max(best, score);
    alpha = Math.max(alpha, best);
    if (alpha >= beta) break;
  }
  return best;
}

/**
 * Chooses a move on a board where symbols vanish, with depth-limited
 * alpha-beta and the line heuristic of the larger boards.
 * @param position - A running position with the AI to move; restored before returning.
 * @param rng - Random source for mistakes and tie-breaks.
 * @returns A legal zero-based cell index.
 */
export function chooseVanishingMove(position: VanishingPosition, settings: HeuristicSettings, rng: () => number): number {
  if (rng() < settings.mistakeRate) return pickRandom(position.candidates(settings.radius), rng);
  return pickBestMove(position.candidates(settings.radius), (cell, alpha) => {
    const won = position.place(cell, AI);
    const score = won ? WIN_SCORE - 1 : -search(position, settings, 1, -Infinity, -alpha, OPPONENT);
    position.undo(AI);
    return score;
  }, settings.deterministicTieBreak, rng);
}

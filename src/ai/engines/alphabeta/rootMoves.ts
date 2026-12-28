import { pickRandom } from "@/ai/rng";

/** Far above any heuristic total, so a found win or loss always dominates. */
export const WIN_SCORE = 1_000_000_000;

/**
 * Plays the best of `moves`. Scores are integers, so searching with a bound
 * just below the best one keeps ties exact while still pruning moves that
 * cannot reach it.
 * @param moves - Legal moves in the order they are searched.
 * @param scoreMove - Scores a move for the AI; the score is exact only above `alpha`.
 * @param deterministic - Whether the first of equally scored moves is played instead of a random one.
 */
export function pickBestMove(
  moves: readonly number[],
  scoreMove: (cell: number, alpha: number) => number,
  deterministic: boolean,
  rng: () => number,
): number {
  let bestScore = -Infinity;
  let best = -1;
  let ties: number[] = [];
  for (const cell of moves) {
    const score = scoreMove(cell, bestScore === -Infinity ? -Infinity : bestScore - 1);
    if (score > bestScore) {
      bestScore = score;
      best = cell;
      ties = [cell];
    } else if (score === bestScore) {
      ties.push(cell);
    }
  }
  return ties.length === 1 || deterministic ? best : pickRandom(ties, rng);
}

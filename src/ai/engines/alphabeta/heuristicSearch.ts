import type { VariantDescriptor } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { PlayerSymbol } from "@/game/types/Symbol.types";

import { AI, getLineGeometry, LinePosition, OPPONENT, type Side } from "@/ai/engines/linePosition";
import { pickRandom } from "@/ai/rng";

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

/**
 * Score for `side`, the player to move, when lines one symbol short decide the
 * game: `side` completes its own with this ply, and otherwise loses to a double
 * threat one ply later. Null when neither is the case.
 */
function scoreThreats(position: LinePosition, depth: number, side: Side, waiting: Side): number | null {
  if (position.threatsOf(side) > 0) return WIN_SCORE - depth;
  return position.hasDoubleThreat(waiting) ? depth + 1 - WIN_SCORE : null;
}

/**
 * Moves worth searching when no threat decides the game. Any move but the block
 * of a single threat loses with the next ply, so only the block is searched.
 */
function movesToSearch(position: LinePosition, settings: HeuristicSettings, waiting: Side): readonly number[] {
  const block = settings.threats ? position.threatCell(waiting) : -1;
  return block === -1 ? position.candidates(settings.radius) : [block];
}

/**
 * Negamax alpha-beta below the root, scored for `side`, the player to move.
 * `depth` counts plies already placed, starting at 1 after the AI's root move.
 */
function search(
  position: LinePosition, settings: HeuristicSettings,
  depth: number, alpha: number, beta: number, side: Side,
): number {
  if (position.stones === position.cells.length || position.isDrawn(side)) return 0;
  const next: Side = side === AI ? OPPONENT : AI;
  const decided = settings.threats ? scoreThreats(position, depth, side, next) : null;
  if (decided !== null) return decided;
  if (depth >= settings.maxDepth) return side === AI ? position.score : -position.score;
  let best = -Infinity;
  for (const cell of movesToSearch(position, settings, next)) {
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
  const position = new LinePosition(getLineGeometry(variant), board, aiSymbol);
  const candidates = position.candidates(settings.radius);
  // A board with a symbol always has an empty cell next to one, so the nearby list is never empty.
  if (rng() < settings.mistakeRate) return pickRandom(position.candidates(1), rng);

  let bestScore = -Infinity;
  let best = -1;
  let ties: number[] = [];
  for (const cell of candidates) {
    const won = position.place(cell, AI);
    // Scores are integers, so a window just below the best keeps ties exact
    // while still pruning moves that cannot reach it.
    const alpha = bestScore === -Infinity ? -Infinity : bestScore - 1;
    const score = won ? WIN_SCORE - 1 : -search(position, settings, 1, -Infinity, -alpha, OPPONENT);
    position.remove(cell, AI);
    if (score > bestScore) {
      bestScore = score;
      best = cell;
      ties = [cell];
    } else if (score === bestScore) {
      ties.push(cell);
    }
  }
  return ties.length === 1 || settings.deterministicTieBreak ? best : pickRandom(ties, rng);
}

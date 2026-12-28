import type { MCTSSettings } from "./config";
import type { SearchGame } from "./searchGame";
import type { Side } from "@/ai/engines/linePosition";
import type { UltimatePosition } from "@/ai/engines/ultimatePosition";

/** Legal moves compared by a smart playout move. */
const SMART_SAMPLES = 3;

/**
 * MCTS on ultimate-9x9. Every legal move is a candidate: blocking is not
 * forced, because sending the opponent to another small board also defends.
 * The hybrid levels play a winning move whenever one is legal, and their
 * playouts prefer the most promising of a few random moves.
 */
export function createUltimateGame(
  position: UltimatePosition, { smartPlayouts }: MCTSSettings, rng: () => number,
): SearchGame {
  function smartMove(side: Side): number {
    const win = position.winningMove(side);
    if (win !== -1) return win;
    let best = position.randomMove(rng);
    let bestPriority = position.priority(best, side);
    for (let sample = 1; sample < SMART_SAMPLES; sample++) {
      const cell = position.randomMove(rng);
      if (cell === best) continue;
      const priority = position.priority(cell, side);
      if (priority > bestPriority) {
        best = cell;
        bestPriority = priority;
      }
    }
    return best;
  }

  return {
    treeMoves(side) {
      const win = smartPlayouts ? position.winningMove(side) : -1;
      return win === -1 ? position.orderedMoves(side) : [win];
    },
    playoutMove: (side) => smartPlayouts ? smartMove(side) : position.randomMove(rng),
    place: (cell, side) => position.place(cell, side),
    remove: (cell, side) => position.remove(cell, side),
    isDrawn: () => position.isDrawn(),
    // Playouts end within the 81 cells of the board, so the limit is never reached.
    estimate: () => 0.5,
  };
}

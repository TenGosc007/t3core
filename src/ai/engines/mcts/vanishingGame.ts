import type { MCTSSettings } from "./config";
import type { SearchGame } from "./searchGame";
import type { VanishingPosition } from "@/ai/engines/vanishingPosition";

import { AI, OPPONENT } from "@/ai/engines/linePosition";

import { estimateLines, promisingCell, sampleCell } from "./lineGame";

/**
 * MCTS on the boards where symbols vanish. Hybrid MCTS keeps only a win, or
 * else the block of the opponent's win, when one exists; threats leave out the
 * symbols that vanish before they count. A playout has no natural end, so
 * it stops at its length limit and is scored by the line heuristic.
 */
export function createVanishingGame(
  position: VanishingPosition, winLength: number, settings: MCTSSettings, rng: () => number,
): SearchGame {
  const { line } = position;
  /** A winning move, or else the block of the opponent's, or -1. */
  const forcedCell = (side: typeof AI | typeof OPPONENT): number => {
    const win = position.winningCell(side);
    return win !== -1 ? win : position.winningCell(side === AI ? OPPONENT : AI);
  };
  return {
    treeMoves(side) {
      const forced = settings.smartPlayouts ? forcedCell(side) : -1;
      return forced !== -1 ? [forced] : position.candidates(settings.radius);
    },
    playoutMove(side) {
      if (!settings.smartPlayouts) return sampleCell(line, rng, false);
      const forced = forcedCell(side);
      return forced !== -1 ? forced : promisingCell(line, rng);
    },
    place: (cell, side) => position.place(cell, side),
    remove: (_cell, side) => position.undo(side),
    isDrawn: () => false,
    estimate: () => estimateLines(line, winLength),
  };
}

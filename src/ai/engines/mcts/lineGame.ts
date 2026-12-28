import type { MCTSSettings } from "./config";
import type { SearchGame } from "./searchGame";
import type { VariantDescriptor } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { PlayerSymbol } from "@/game/types/Symbol.types";

import { AI, EMPTY, getLineGeometry, LinePosition, OPPONENT, type Side } from "@/ai/engines/linePosition";

/** Random cells tried before a playout falls back to a scan. */
const SAMPLE_TRIES = 48;
/** Nearby cells compared by a smart playout move. */
const SMART_SAMPLES = 3;

const other = (side: Side): Side => (side === AI ? OPPONENT : AI);

/** A random empty cell; with `near`, only cells next to a symbol qualify when one is found. */
export function sampleCell(position: LinePosition, rng: () => number, near: boolean): number {
  const size = position.cells.length;
  for (let attempt = 0; attempt < SAMPLE_TRIES; attempt++) {
    const cell = Math.floor(rng() * size);
    if (position.cells[cell] === EMPTY && (!near || position.hasNeighbor(cell, 1))) return cell;
  }
  const start = Math.floor(rng() * size);
  for (let offset = 0; offset < size; offset++) {
    const cell = (start + offset) % size;
    if (position.cells[cell] === EMPTY) return cell;
  }
  return -1;
}

/** Hybrid playout move: win, block, or the most promising of a few nearby cells. */
function smartMove(position: LinePosition, toMove: Side, rng: () => number): number {
  const win = position.threatCell(toMove);
  if (win !== -1) return win;
  const block = position.threatCell(other(toMove));
  return block !== -1 ? block : promisingCell(position, rng);
}

/** The most promising of a few random empty cells near the symbols. */
export function promisingCell(position: LinePosition, rng: () => number): number {
  let best = sampleCell(position, rng, true);
  let bestPriority = position.priority(best);
  for (let sample = 1; sample < SMART_SAMPLES; sample++) {
    const cell = sampleCell(position, rng, true);
    if (cell === best) continue;
    const priority = position.priority(cell);
    if (priority > bestPriority) {
      best = cell;
      bestPriority = priority;
    }
  }
  return best;
}

/** The expected result for the AI of a capped playout; the heuristic total of an open one-short line maps to about 0.88. */
export function estimateLines(position: LinePosition, winLength: number): number {
  return 0.5 + 0.5 * Math.tanh(position.score / 10 ** (winLength - 2));
}

/**
 * MCTS on the boards where cells in a line win. Hybrid MCTS keeps only a win,
 * or else the block of the opponent's win, when one exists; plain MCTS keeps
 * every cell near the symbols.
 */
export function createLineGame(
  board: BoardSnapshot, variant: VariantDescriptor, aiSymbol: PlayerSymbol, settings: MCTSSettings, rng: () => number,
): SearchGame {
  const position = new LinePosition(getLineGeometry(variant), board, aiSymbol);
  return {
    treeMoves(side) {
      if (settings.smartPlayouts) {
        const win = position.threatCell(side);
        if (win !== -1) return [win];
        const block = position.threatCell(other(side));
        if (block !== -1) return [block];
      }
      return position.candidates(settings.radius);
    },
    playoutMove: (side) => settings.smartPlayouts ? smartMove(position, side, rng) : sampleCell(position, rng, false),
    place: (cell, side) => position.place(cell, side),
    remove: (cell, side) => position.remove(cell, side),
    isDrawn: (side) => position.isDrawn(side),
    estimate: () => estimateLines(position, variant.winLength),
  };
}

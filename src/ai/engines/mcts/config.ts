import type { AIDifficulty } from "@/ai/difficulty";
import type { AICustomParameters } from "@/ai/providers/types";
import type { VariantId } from "@/game/contracts";

import { VARIANT } from "@/game/constants";

/**
 * Parameters of the custom MCTS difficulty, selected with `engine: "mcts"` and
 * `difficulty: "custom"`. Omitted values use the variant's normal preset.
 * Custom searches always use the smart (hybrid) playouts of hard and expert.
 * getCapabilities() lists the ranges of each variant as customParameters.
 */
export type MCTSCustomOptions = {
  /** Simulations per move; an integer whose range depends on the variant. */
  readonly iterations?: number;
  /** UCT exploration constant, from 0 to 4; higher values explore more. Defaults to 1.4. */
  readonly exploration?: number;
};

/** Custom parameters after the catalog has filled defaults and checked ranges. */
export type MCTSCustomSettings = Required<MCTSCustomOptions>;

/** Search settings of one MCTS level on one board. */
export type MCTSSettings = {
  /** Simulations per move; the only budget, so a seed reproduces the moves. */
  readonly iterations: number;
  /** UCT exploration constant: higher values try less visited moves more often. */
  readonly exploration: number;
  /**
   * Hybrid MCTS: the tree plays a winning move or a forced block when one
   * exists, and playouts take a win, block a loss and otherwise prefer the
   * most promising of a few cells near the symbols. Without it, the tree
   * considers every nearby cell and playouts pick random empty cells, as in plain MCTS.
   */
  readonly smartPlayouts: boolean;
  /** Field of view of the tree: moves are empty cells within this many cells of an occupied one. Unused on ultimate-9x9. */
  readonly radius: number;
  /** Playout length cap in plies; a capped playout is scored by the line heuristic. */
  readonly playoutLimit: number;
};

/** The usual UCT constant, close to the square root of two. */
const EXPLORATION = 1.4;

/** Board-dependent settings shared by every level of a variant. */
type BoardSettings = Pick<MCTSSettings, "radius" | "playoutLimit"> & {
  /** Simulations of easy, normal, hard and expert, in that order. */
  readonly iterations: readonly [number, number, number, number];
  /** Largest custom simulation count. */
  readonly maxIterations: number;
};

/**
 * On 3x3 the tree may play any empty cell; on the larger boards it considers
 * cells next to the symbols. Playouts on 15x15 stop after 30 plies. On 9x9 the
 * rules already narrow the moves to a small board, so the tree considers them all.
 * Where symbols vanish the board never fills up, so only the limit ends a long
 * playout. Ten plies beat longer ones there: a random game soon replaces every
 * symbol of the position it started from. Normal on 7x7 needs 1000
 * simulations to beat easy, because random playouts say little about so many moves.
 */
const BOARDS: Readonly<Record<VariantId, BoardSettings>> = Object.freeze({
  [VARIANT.CLASSIC_3X3]: { radius: 2, playoutLimit: 9, iterations: [30, 150, 1500, 6000], maxIterations: 20_000 },
  [VARIANT.FOUR_IN_ROW_5X5]: { radius: 1, playoutLimit: 25, iterations: [100, 400, 500, 6000], maxIterations: 20_000 },
  [VARIANT.FIVE_IN_ROW_7X7]: { radius: 1, playoutLimit: 49, iterations: [100, 400, 800, 6000], maxIterations: 20_000 },
  [VARIANT.GOMOKU_15X15]: { radius: 1, playoutLimit: 30, iterations: [100, 800, 1500, 5000], maxIterations: 20_000 },
  [VARIANT.ULTIMATE_9X9]: { radius: 0, playoutLimit: 81, iterations: [100, 400, 1500, 6000], maxIterations: 20_000 },
  [VARIANT.VANISHING_3X3]: { radius: 2, playoutLimit: 10, iterations: [30, 150, 1500, 6000], maxIterations: 20_000 },
  [VARIANT.VANISHING_5X5]: { radius: 1, playoutLimit: 10, iterations: [100, 400, 500, 6000], maxIterations: 20_000 },
  [VARIANT.VANISHING_7X7]: { radius: 1, playoutLimit: 10, iterations: [100, 1000, 1500, 6000], maxIterations: 20_000 },
});

function levels(board: BoardSettings): Readonly<Record<AIDifficulty, MCTSSettings>> {
  // Plain MCTS on easy and normal, hybrid MCTS with smart playouts on hard and expert.
  const level = (iterations: number, smartPlayouts: boolean): MCTSSettings => Object.freeze({
    iterations, exploration: EXPLORATION, smartPlayouts, radius: board.radius, playoutLimit: board.playoutLimit,
  });
  const [easy, normal, hard, expert] = board.iterations;
  return Object.freeze({
    easy: level(easy, false), normal: level(normal, false), hard: level(hard, true), expert: level(expert, true),
  });
}

/**
 * MCTS presets per variant and difficulty. Easy and normal run plain MCTS with
 * random playouts; hard and expert run hybrid MCTS with smart playouts. Levels
 * also differ in the number of simulations.
 */
export const MCTS_CONFIG: Readonly<Record<VariantId, Readonly<Record<AIDifficulty, MCTSSettings>>>> = Object.freeze({
  [VARIANT.CLASSIC_3X3]: levels(BOARDS[VARIANT.CLASSIC_3X3]),
  [VARIANT.FOUR_IN_ROW_5X5]: levels(BOARDS[VARIANT.FOUR_IN_ROW_5X5]),
  [VARIANT.FIVE_IN_ROW_7X7]: levels(BOARDS[VARIANT.FIVE_IN_ROW_7X7]),
  [VARIANT.GOMOKU_15X15]: levels(BOARDS[VARIANT.GOMOKU_15X15]),
  [VARIANT.ULTIMATE_9X9]: levels(BOARDS[VARIANT.ULTIMATE_9X9]),
  [VARIANT.VANISHING_3X3]: levels(BOARDS[VARIANT.VANISHING_3X3]),
  [VARIANT.VANISHING_5X5]: levels(BOARDS[VARIANT.VANISHING_5X5]),
  [VARIANT.VANISHING_7X7]: levels(BOARDS[VARIANT.VANISHING_7X7]),
});

/** Custom difficulty ranges of a variant, with defaults from its normal preset. */
export function mctsCustomParameters(variant: VariantId): AICustomParameters {
  return Object.freeze({
    iterations: Object.freeze({
      type: "integer", min: 10, max: BOARDS[variant].maxIterations, default: MCTS_CONFIG[variant].normal.iterations,
    }),
    exploration: Object.freeze({ type: "number", min: 0, max: 4, default: EXPLORATION }),
  });
}

/** Settings of the custom difficulty: hybrid playouts on the variant's field of view. */
export function customMCTSSettings(variant: VariantId, { iterations, exploration }: MCTSCustomSettings): MCTSSettings {
  const { radius, playoutLimit } = BOARDS[variant];
  return Object.freeze({ iterations, exploration, smartPlayouts: true, radius, playoutLimit });
}

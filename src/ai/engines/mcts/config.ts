import type { MCTSSettings } from "./mctsSearch";
import type { AIDifficulty } from "@/ai/difficulty";
import type { AICustomParameters } from "@/ai/providers/types";
import type { VariantId } from "@/game/contracts";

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
 * cells next to the symbols. Playouts on 15x15 stop after 30 plies.
 */
const BOARDS: Readonly<Record<VariantId, BoardSettings>> = Object.freeze({
  "classic-3x3": { radius: 2, playoutLimit: 9, iterations: [30, 150, 1500, 6000], maxIterations: 20_000 },
  "four-in-row-5x5": { radius: 1, playoutLimit: 25, iterations: [100, 400, 500, 6000], maxIterations: 20_000 },
  "five-in-row-7x7": { radius: 1, playoutLimit: 49, iterations: [100, 400, 800, 6000], maxIterations: 20_000 },
  "gomoku-15x15": { radius: 1, playoutLimit: 30, iterations: [100, 800, 1500, 5000], maxIterations: 20_000 },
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
  "classic-3x3": levels(BOARDS["classic-3x3"]),
  "four-in-row-5x5": levels(BOARDS["four-in-row-5x5"]),
  "five-in-row-7x7": levels(BOARDS["five-in-row-7x7"]),
  "gomoku-15x15": levels(BOARDS["gomoku-15x15"]),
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

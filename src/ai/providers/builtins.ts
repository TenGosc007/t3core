import type { AIProvider, AIStrategy } from "./types";
import type { AIDifficulty } from "@/ai/difficulty";
import type { AlphaBetaStrategyOptions } from "@/ai/engines/alphabeta/AlphaBetaStrategy";
import type { AlphaBetaCustomSettings } from "@/ai/engines/alphabeta/config";
import type { MCTSCustomSettings } from "@/ai/engines/mcts/config";
import type { MoveStrategy } from "@/ai/types";

import { AI_DIFFICULTIES, CUSTOM_DIFFICULTY, isAIDifficulty } from "@/ai/difficulty";
import { AlphaBetaStrategy } from "@/ai/engines/alphabeta/AlphaBetaStrategy";
import { ALPHA_BETA_CUSTOM_PARAMETERS, heuristicCustomParameters } from "@/ai/engines/alphabeta/config";
import { mctsCustomParameters } from "@/ai/engines/mcts/config";
import { MCTSStrategy, type MCTSStrategyOptions } from "@/ai/engines/mcts/MCTSStrategy";
import { RandomStrategy } from "@/ai/engines/random/RandomStrategy";
import { VARIANT_IDS } from "@/game/constants";

/**
 * Provider versions change when move-selection behavior changes. 2.0.0 added
 * easy and expert and made normal block immediate threats. The custom difficulty
 * adds a configuration without changing any preset, so the version stayed.
 * 2.1.0 adds the heuristic search of the larger boards; classic-3x3 play is unchanged.
 */
const ALPHA_BETA_VERSION = "2.1.0";
const RANDOM_VERSION = "1.0.0";
const MCTS_VERSION = "1.0.0";
const DEFAULT_DIFFICULTY: AIDifficulty = "normal";

/** Check the options object, its keys and the seed that both built-in engines accept. */
function validateCommon(options: unknown, keys: readonly string[]): { options: object; seed?: number } {
  if (typeof options !== "object" || options === null || Array.isArray(options)) {
    throw new TypeError("AI options must be an object.");
  }
  for (const key of Object.keys(options)) {
    if (!keys.includes(key)) throw new TypeError("Unsupported AI option: " + key);
  }
  const seed = "seed" in options ? options.seed : undefined;
  if (seed !== undefined && (typeof seed !== "number" || !Number.isFinite(seed))) {
    throw new TypeError("AI seed must be a finite number.");
  }
  return { options, seed };
}

/** The catalog has already filled defaults and checked ranges; keep only the known numbers. */
export function readAlphaBetaCustom(value: unknown): AlphaBetaCustomSettings {
  if (typeof value !== "object" || value === null || !("maxDepth" in value) || !("mistakeRate" in value) ||
      typeof value.maxDepth !== "number" || typeof value.mistakeRate !== "number") {
    throw new TypeError("The custom AI difficulty needs maxDepth and mistakeRate.");
  }
  return Object.freeze({ maxDepth: value.maxDepth, mistakeRate: value.mistakeRate });
}

function validateAlphaBeta(input: unknown): AlphaBetaStrategyOptions {
  const { options, seed } = validateCommon(input, ["seed", "difficulty", "custom"]);
  const difficulty = "difficulty" in options ? options.difficulty : undefined;
  const custom = "custom" in options ? options.custom : undefined;
  if (difficulty === CUSTOM_DIFFICULTY) return { seed, difficulty, custom: readAlphaBetaCustom(custom) };
  if (custom !== undefined) throw new TypeError("AI option custom requires difficulty: custom.");
  if (difficulty !== undefined && !isAIDifficulty(difficulty)) {
    throw new TypeError("Unsupported AI difficulty: " + String(difficulty));
  }
  return { seed, difficulty: difficulty ?? DEFAULT_DIFFICULTY };
}

/** The catalog has already filled defaults and checked ranges; keep only the known numbers. */
export function readMCTSCustom(value: unknown): MCTSCustomSettings {
  if (typeof value !== "object" || value === null || !("iterations" in value) || !("exploration" in value) ||
      typeof value.iterations !== "number" || typeof value.exploration !== "number") {
    throw new TypeError("The custom MCTS difficulty needs iterations and exploration.");
  }
  return Object.freeze({ iterations: value.iterations, exploration: value.exploration });
}

function validateMCTS(input: unknown): MCTSStrategyOptions {
  const { options, seed } = validateCommon(input, ["seed", "difficulty", "custom"]);
  const difficulty = "difficulty" in options ? options.difficulty : undefined;
  const custom = "custom" in options ? options.custom : undefined;
  if (difficulty === CUSTOM_DIFFICULTY) return { seed, difficulty, custom: readMCTSCustom(custom) };
  if (custom !== undefined) throw new TypeError("AI option custom requires difficulty: custom.");
  if (difficulty !== undefined && !isAIDifficulty(difficulty)) {
    throw new TypeError("Unsupported AI difficulty: " + String(difficulty));
  }
  return { seed, difficulty: difficulty ?? DEFAULT_DIFFICULTY };
}

function validateRandom(input: unknown): { seed?: number } {
  return { seed: validateCommon(input, ["seed"]).seed };
}

function adapt(strategy: MoveStrategy): AIStrategy {
  return {
    async calculateMove(input, { signal }) {
      if (signal.aborted) throw new Error("AI request aborted.");
      return strategy.calculateMove(input.board, input, { signal });
    },
    dispose() {},
  };
}

/** Every built-in engine supports every implemented variant. */
const supportedVariants: readonly string[] = VARIANT_IDS;

const alphaBetaProvider: AIProvider<"alphabeta", AlphaBetaStrategyOptions> =
  Object.freeze({
    id: "alphabeta",
    version: ALPHA_BETA_VERSION,
    supportedVariants,
    difficulties: AI_DIFFICULTIES,
    defaultDifficulty: DEFAULT_DIFFICULTY,
    acceptsSeed: true,
    customParameters: Object.freeze({
      "classic-3x3": ALPHA_BETA_CUSTOM_PARAMETERS,
      "four-in-row-5x5": heuristicCustomParameters("four-in-row-5x5"),
      "five-in-row-7x7": heuristicCustomParameters("five-in-row-7x7"),
      "gomoku-15x15": heuristicCustomParameters("gomoku-15x15"),
    }),
    validateOptions: validateAlphaBeta,
    create: (options: AlphaBetaStrategyOptions) => adapt(new AlphaBetaStrategy(options)),
  });

const randomProvider: AIProvider<"random", { seed?: number }> = Object.freeze({
  id: "random",
  version: RANDOM_VERSION,
  supportedVariants,
  difficulties: Object.freeze([]),
  defaultDifficulty: null,
  acceptsSeed: true,
  validateOptions: validateRandom,
  create: (options: { seed?: number }) => adapt(new RandomStrategy(options)),
});

const mctsProvider: AIProvider<"mcts", MCTSStrategyOptions> = Object.freeze({
  id: "mcts",
  version: MCTS_VERSION,
  supportedVariants,
  difficulties: AI_DIFFICULTIES,
  defaultDifficulty: DEFAULT_DIFFICULTY,
  acceptsSeed: true,
  customParameters: Object.freeze(Object.fromEntries(VARIANT_IDS.map((variant) => [variant, mctsCustomParameters(variant)]))),
  validateOptions: validateMCTS,
  create: (options: MCTSStrategyOptions) => adapt(new MCTSStrategy(options)),
});

/** Built-in engines in the order capabilities list them: the searches first, the random baseline last. */
export const BUILTIN_PROVIDERS: readonly AIProvider[] = Object.freeze([alphaBetaProvider, mctsProvider, randomProvider]);

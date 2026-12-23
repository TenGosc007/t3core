import type { AIPlayerSummary, AIEngineId } from "./players";
import type { AIProvider } from "./types";
import type { AlphaBetaStrategyOptions } from "@/ai/engines/alphabeta/AlphaBetaStrategy";
import type { MCTSCustomSettings } from "@/ai/engines/mcts/config";

import { AI_DIFFICULTIES, CUSTOM_DIFFICULTY } from "@/ai/difficulty";
import { AlphaBetaStrategy } from "@/ai/engines/alphabeta/AlphaBetaStrategy";
import { ALPHA_BETA_CUSTOM_PARAMETERS, heuristicCustomParameters } from "@/ai/engines/alphabeta/config";
import { mctsCustomParameters } from "@/ai/engines/mcts/config";
import { MCTSStrategy, type MCTSStrategyOptions } from "@/ai/engines/mcts/MCTSStrategy";
import { RandomStrategy } from "@/ai/engines/random/RandomStrategy";
import { VARIANT, VARIANT_IDS } from "@/game/constants";

import { adaptStrategy, DEFAULT_DIFFICULTY, readAlphaBetaCustom, validateCommon, validateLeveled } from "./engineOptions";
import { BUILTIN_ENGINE } from "./players";

/**
 * A provider that ships with t3core. Besides the public provider contract it
 * describes a player from its validated options, so snapshots and game
 * summaries can report the resolved difficulty, custom parameters and seed.
 */
export type BuiltinProvider<Id extends AIEngineId = AIEngineId, Options extends object = object> =
  AIProvider<Id, Options> & {
    /** Describes a player from the options that validateOptions() returned. */
    describe(options: Options): AIPlayerSummary;
  };

/**
 * Provider versions change when move-selection behavior changes. 2.0.0 added
 * easy and expert and made normal block immediate threats. The custom difficulty
 * adds a configuration without changing any preset, so the version stayed.
 * 2.1.0 adds the heuristic search of the larger boards; classic-3x3 play is unchanged.
 */
const ALPHA_BETA_VERSION = "2.1.0";
const RANDOM_VERSION = "1.0.0";
const MCTS_VERSION = "1.0.0";
/** Language of every built-in engine. */
const IMPLEMENTATION = "typescript";

/** The catalog has already filled defaults and checked ranges; keep only the known numbers. */
function readMCTSCustom(value: unknown): MCTSCustomSettings {
  if (typeof value !== "object" || value === null || !("iterations" in value) || !("exploration" in value) ||
      typeof value.iterations !== "number" || typeof value.exploration !== "number") {
    throw new TypeError("The custom MCTS difficulty needs iterations and exploration.");
  }
  return Object.freeze({ iterations: value.iterations, exploration: value.exploration });
}

function validateRandom(input: unknown): { seed?: number } {
  return { seed: validateCommon(input, ["seed"]).seed };
}

/** Every built-in engine supports every implemented variant. */
const supportedVariants: readonly string[] = VARIANT_IDS;

const alphaBetaProvider: BuiltinProvider<typeof BUILTIN_ENGINE.ALPHA_BETA, AlphaBetaStrategyOptions> =
  Object.freeze({
    id: BUILTIN_ENGINE.ALPHA_BETA,
    algorithm: BUILTIN_ENGINE.ALPHA_BETA,
    implementation: IMPLEMENTATION,
    version: ALPHA_BETA_VERSION,
    supportedVariants,
    difficulties: AI_DIFFICULTIES,
    defaultDifficulty: DEFAULT_DIFFICULTY,
    acceptsSeed: true,
    customParameters: Object.freeze({
      [VARIANT.CLASSIC_3X3]: ALPHA_BETA_CUSTOM_PARAMETERS,
      [VARIANT.FOUR_IN_ROW_5X5]: heuristicCustomParameters(VARIANT.FOUR_IN_ROW_5X5),
      [VARIANT.FIVE_IN_ROW_7X7]: heuristicCustomParameters(VARIANT.FIVE_IN_ROW_7X7),
      [VARIANT.GOMOKU_15X15]: heuristicCustomParameters(VARIANT.GOMOKU_15X15),
    }),
    validateOptions: (input: unknown) => validateLeveled(input, readAlphaBetaCustom),
    create: (options: AlphaBetaStrategyOptions) => adaptStrategy(new AlphaBetaStrategy(options)),
    describe: (options: AlphaBetaStrategyOptions) => Object.freeze({
      engine: BUILTIN_ENGINE.ALPHA_BETA,
      difficulty: options.difficulty ?? DEFAULT_DIFFICULTY,
      custom: options.difficulty === CUSTOM_DIFFICULTY ? options.custom : null,
      seed: options.seed ?? null,
    }),
  });

const mctsProvider: BuiltinProvider<typeof BUILTIN_ENGINE.MCTS, MCTSStrategyOptions> = Object.freeze({
  id: BUILTIN_ENGINE.MCTS,
  algorithm: BUILTIN_ENGINE.MCTS,
  implementation: IMPLEMENTATION,
  version: MCTS_VERSION,
  supportedVariants,
  difficulties: AI_DIFFICULTIES,
  defaultDifficulty: DEFAULT_DIFFICULTY,
  acceptsSeed: true,
  customParameters: Object.freeze(Object.fromEntries(VARIANT_IDS.map((variant) => [variant, mctsCustomParameters(variant)]))),
  validateOptions: (input: unknown) => validateLeveled(input, readMCTSCustom),
  create: (options: MCTSStrategyOptions) => adaptStrategy(new MCTSStrategy(options)),
  describe: (options: MCTSStrategyOptions) => Object.freeze({
    engine: BUILTIN_ENGINE.MCTS,
    difficulty: options.difficulty ?? DEFAULT_DIFFICULTY,
    custom: options.difficulty === CUSTOM_DIFFICULTY ? options.custom : null,
    seed: options.seed ?? null,
  }),
});

const randomProvider: BuiltinProvider<typeof BUILTIN_ENGINE.RANDOM, { seed?: number }> = Object.freeze({
  id: BUILTIN_ENGINE.RANDOM,
  algorithm: BUILTIN_ENGINE.RANDOM,
  implementation: IMPLEMENTATION,
  version: RANDOM_VERSION,
  supportedVariants,
  difficulties: Object.freeze([]),
  defaultDifficulty: null,
  acceptsSeed: true,
  validateOptions: validateRandom,
  create: (options: { seed?: number }) => adaptStrategy(new RandomStrategy(options)),
  describe: (options: { seed?: number }) => Object.freeze({
    engine: BUILTIN_ENGINE.RANDOM, difficulty: null, custom: null, seed: options.seed ?? null,
  }),
});

/** Built-in engines in the order capabilities list them: the searches first, the random baseline last. */
export const BUILTIN_PROVIDERS: readonly BuiltinProvider[] = Object.freeze([alphaBetaProvider, mctsProvider, randomProvider]);

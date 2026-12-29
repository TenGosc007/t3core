import type { AIDifficulty } from "@/ai/difficulty";
import type { AlphaBetaStrategyOptions } from "@/ai/engines/alphabeta/AlphaBetaStrategy";
import type { AlphaBetaCustomOptions } from "@/ai/engines/alphabeta/config";
import type { AIProvider } from "@/ai/providers/types";

import { AI_DIFFICULTIES } from "@/ai/difficulty";
import {
  ALPHA_BETA_VARIANT_PARAMETERS, heuristicCustomParameters, ultimateCustomParameters, vanishingCustomParameters,
} from "@/ai/engines/alphabeta/config";
import { adaptStrategy, DEFAULT_DIFFICULTY, readAlphaBetaCustom, validateLeveled } from "@/ai/providers/engineOptions";
import { BUILTIN_ENGINE } from "@/ai/providers/players";
import { VARIANT, VARIANT_IDS } from "@/game/constants";

import { RustAlphaBetaStrategy } from "./RustAlphaBetaStrategy";

/** IDs of the Rust engines by name, for internal code. */
const RUST_ENGINE = Object.freeze({
  ALPHA_BETA: "alphabeta-rust",
} as const);

/** IDs of the engines written in Rust, in the order of {@link rustEngines}. Frozen. */
export const RUST_ENGINE_IDS = Object.freeze([RUST_ENGINE.ALPHA_BETA] as const);

/** ID of an engine written in Rust; see {@link RUST_ENGINE_IDS}. */
export type RustEngineId = (typeof RUST_ENGINE_IDS)[number];

const engineIds: ReadonlySet<string> = new Set(RUST_ENGINE_IDS);

/**
 * Checks untrusted data, such as saved settings or a CLI flag, for the ID of a
 * Rust engine. For the engines built into t3core use isAIEngineId().
 * @param value - Any value.
 * @returns Whether `value` is one of {@link RUST_ENGINE_IDS}.
 */
export function isRustEngineId(value: unknown): value is RustEngineId {
  return typeof value === "string" && engineIds.has(value);
}

/**
 * The ranges of the TypeScript engine with a deeper search on the larger
 * boards. On an Apple M1 Pro the slowest of 800 measured moves took about 0.2 s
 * on 5x5 and 7x7. On 15x15, depth 6 stays under 0.1 s for nine moves in ten but
 * reached 0.9 s; it is allowed because it clearly beats every preset there. On
 * ultimate-9x9, depth 8 takes about 0.3 s for the first move and at most 0.15 s
 * later, and won three games for each one it lost against the depth of expert.
 * Where symbols vanish, the slowest move at depth 7 on 5x5 took a quarter of a
 * second. Depth 5 on 7x7 is allowed because it won four games for each one it
 * lost against expert, but a few moves in ten thousand take 0.5 to 4 s.
 */
const CUSTOM_PARAMETERS = Object.freeze({
  ...ALPHA_BETA_VARIANT_PARAMETERS,
  [VARIANT.FOUR_IN_ROW_5X5]: heuristicCustomParameters(VARIANT.FOUR_IN_ROW_5X5, 12),
  [VARIANT.FIVE_IN_ROW_7X7]: heuristicCustomParameters(VARIANT.FIVE_IN_ROW_7X7, 7),
  [VARIANT.GOMOKU_15X15]: heuristicCustomParameters(VARIANT.GOMOKU_15X15, 6),
  [VARIANT.ULTIMATE_9X9]: ultimateCustomParameters(8),
  [VARIANT.VANISHING_5X5]: vanishingCustomParameters(VARIANT.VANISHING_5X5, 7),
  [VARIANT.VANISHING_7X7]: vanishingCustomParameters(VARIANT.VANISHING_7X7, 5),
});

/**
 * Configuration of `engine: "alphabeta-rust"`: the options of the built-in
 * alphabeta. Only the range of custom.maxDepth differs: up to 12 on
 * four-in-row-5x5, 7 on five-in-row-7x7, 6 on gomoku-15x15, 8 on ultimate-9x9,
 * 7 on vanishing-5x5 and 5 on vanishing-7x7.
 */
export type RustAlphaBetaOptions =
  | {
    /** Search preset, easiest to strongest: easy, normal (default), hard, expert. */
    readonly difficulty?: AIDifficulty;
    /** Parameters are accepted only with difficulty: "custom". */
    readonly custom?: never;
    /** Finite numeric seed; omitted means Math.random. Restart keeps the sequence. */
    readonly seed?: number;
  }
  | {
    /** Uses the parameters in custom instead of a preset. */
    readonly difficulty: "custom";
    /** Search depth and random-move rate; omitted values use the normal preset. */
    readonly custom: AlphaBetaCustomOptions;
    /** Finite numeric seed; omitted means Math.random. Restart keeps the sequence. */
    readonly seed?: number;
  };

/**
 * Alpha-beta search written in Rust and compiled to WebAssembly. Experimental.
 * On every variant it plays the same moves as the built-in alphabeta from the
 * same difficulty and seed. Register it with aiProviders and select it with
 * `engine: "alphabeta-rust"`. The module loads during the first
 * calculation; when it cannot, the action reports ai_initialization_failed.
 * @example
 * new TicTacToe({
 *   mode: "singleplayer",
 *   aiProviders: [rustAlphaBeta],
 *   ai: { engine: "alphabeta-rust", difficulty: "expert" },
 * });
 */
export const rustAlphaBeta: AIProvider<typeof RUST_ENGINE.ALPHA_BETA, AlphaBetaStrategyOptions, RustAlphaBetaOptions> =
  Object.freeze({
    id: RUST_ENGINE.ALPHA_BETA,
    algorithm: BUILTIN_ENGINE.ALPHA_BETA,
    implementation: "rust",
    version: "0.3.0",
    supportedVariants: VARIANT_IDS,
    difficulties: AI_DIFFICULTIES,
    defaultDifficulty: DEFAULT_DIFFICULTY,
    acceptsSeed: true,
    customParameters: CUSTOM_PARAMETERS,
    validateOptions: (input: unknown) => validateLeveled(input, readAlphaBetaCustom),
    create: (options: AlphaBetaStrategyOptions) => adaptStrategy(new RustAlphaBetaStrategy(options)),
  });

/**
 * Every engine written in Rust, to pass as aiProviders to the constructor,
 * getCapabilities() and getVariants(). Frozen.
 */
export const rustEngines = Object.freeze([rustAlphaBeta] as const);

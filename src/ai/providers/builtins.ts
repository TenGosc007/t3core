import type { AIProvider, AIStrategy } from "./types";
import type { AIDifficulty } from "@/ai/difficulty";
import type { MoveStrategy } from "@/ai/types";

import { AI_DIFFICULTIES, isAIDifficulty } from "@/ai/difficulty";
import { AlphaBetaStrategy } from "@/ai/engines/alphabeta/AlphaBetaStrategy";
import { RandomStrategy } from "@/ai/engines/random/RandomStrategy";

/**
 * Provider versions change when move-selection behavior changes. 2.0.0 added
 * easy and expert and made normal block immediate threats.
 */
const ALPHA_BETA_VERSION = "2.0.0";
const RANDOM_VERSION = "1.0.0";
const DEFAULT_DIFFICULTY: AIDifficulty = "normal";

function validate(options: unknown, allowDifficulty: boolean): { seed?: number; difficulty?: AIDifficulty } {
  if (typeof options !== "object" || options === null || Array.isArray(options)) {
    throw new TypeError("AI options must be an object.");
  }
  for (const key of Object.keys(options)) {
    if (key !== "seed" && !(allowDifficulty && key === "difficulty")) {
      throw new TypeError("Unsupported AI option: " + key);
    }
  }
  const seed = "seed" in options ? options.seed : undefined;
  const difficulty = "difficulty" in options ? options.difficulty : undefined;
  if (seed !== undefined && (typeof seed !== "number" || !Number.isFinite(seed))) {
    throw new TypeError("AI seed must be a finite number.");
  }
  if (difficulty !== undefined && !isAIDifficulty(difficulty)) {
    throw new TypeError("Unsupported AI difficulty: " + String(difficulty));
  }
  return { seed, ...(allowDifficulty ? { difficulty: difficulty ?? DEFAULT_DIFFICULTY } : {}) };
}

function adapt(strategy: MoveStrategy): AIStrategy {
  return {
    async calculateMove(input, { signal }) {
      if (signal.aborted) throw new Error("AI request aborted.");
      return strategy.calculateMove(input.board, input);
    },
    dispose() {},
  };
}

const supportedVariants = Object.freeze(["classic-3x3"]);

const alphaBetaProvider: AIProvider<"alphabeta", { seed?: number; difficulty?: AIDifficulty }> =
  Object.freeze({
    id: "alphabeta",
    version: ALPHA_BETA_VERSION,
    supportedVariants,
    difficulties: AI_DIFFICULTIES,
    defaultDifficulty: DEFAULT_DIFFICULTY,
    acceptsSeed: true,
    validateOptions: (options: unknown) => validate(options, true),
    create: (options: { seed?: number; difficulty?: AIDifficulty }) => adapt(new AlphaBetaStrategy(options)),
  });

const randomProvider: AIProvider<"random", { seed?: number }> = Object.freeze({
  id: "random",
  version: RANDOM_VERSION,
  supportedVariants,
  difficulties: Object.freeze([]),
  defaultDifficulty: null,
  acceptsSeed: true,
  validateOptions: (options: unknown) => validate(options, false),
  create: (options: { seed?: number }) => adapt(new RandomStrategy(options)),
});

export const BUILTIN_PROVIDERS: readonly AIProvider[] = Object.freeze([alphaBetaProvider, randomProvider]);

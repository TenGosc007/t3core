/** Option validation and adaptation shared by the engines that ship with t3core, in TypeScript and in Rust. */
import type { AIStrategy } from "./types";
import type { AIDifficulty } from "@/ai/difficulty";
import type { AlphaBetaCustomSettings } from "@/ai/engines/alphabeta/config";
import type { MoveStrategy } from "@/ai/types";

import { CUSTOM_DIFFICULTY, isAIDifficulty } from "@/ai/difficulty";

export const DEFAULT_DIFFICULTY: AIDifficulty = "normal";

/** Normalized options of an engine with presets and a custom difficulty. */
export type LeveledOptions<Custom> =
  | { readonly difficulty: AIDifficulty; readonly seed?: number }
  | { readonly difficulty: typeof CUSTOM_DIFFICULTY; readonly custom: Custom; readonly seed?: number };

/** Check the options object, its keys and the seed that every built-in engine accepts. */
export function validateCommon(options: unknown, keys: readonly string[]): { options: object; seed?: number } {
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

/**
 * Validates the options of an engine with presets: the seed, a preset with the
 * default filled in, or the custom difficulty with its parameters read by `readCustom`.
 */
export function validateLeveled<Custom>(input: unknown, readCustom: (value: unknown) => Custom): LeveledOptions<Custom> {
  const { options, seed } = validateCommon(input, ["seed", "difficulty", "custom"]);
  const difficulty = "difficulty" in options ? options.difficulty : undefined;
  const custom = "custom" in options ? options.custom : undefined;
  if (difficulty === CUSTOM_DIFFICULTY) return { seed, difficulty, custom: readCustom(custom) };
  if (custom !== undefined) throw new TypeError("AI option custom requires difficulty: custom.");
  if (difficulty !== undefined && !isAIDifficulty(difficulty)) {
    throw new TypeError("Unsupported AI difficulty: " + String(difficulty));
  }
  return { seed, difficulty: difficulty ?? DEFAULT_DIFFICULTY };
}

/** The catalog has already filled defaults and checked ranges; keep only the known numbers. */
export function readAlphaBetaCustom(value: unknown): AlphaBetaCustomSettings {
  if (typeof value !== "object" || value === null || !("maxDepth" in value) || !("mistakeRate" in value) ||
      typeof value.maxDepth !== "number" || typeof value.mistakeRate !== "number") {
    throw new TypeError("The custom AI difficulty needs maxDepth and mistakeRate.");
  }
  return Object.freeze({ maxDepth: value.maxDepth, mistakeRate: value.mistakeRate });
}

/** Exposes an engine that owns no resources through the provider contract. */
export function adaptStrategy(strategy: MoveStrategy): AIStrategy {
  return {
    async calculateMove(input, { signal }) {
      if (signal.aborted) throw new Error("AI request aborted.");
      return strategy.calculateMove(input.board, input, { signal });
    },
    dispose() {},
  };
}

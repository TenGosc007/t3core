import type { AIDifficulty } from "@/ai/difficulty";
import type { AIPlayerSummary } from "@/sessions/state/types";

import { CUSTOM_DIFFICULTY, isAIDifficulty } from "@/ai/difficulty";
import { readAlphaBetaCustom, readMCTSCustom } from "@/ai/providers/builtins";

const EXTERNAL: AIPlayerSummary = Object.freeze({ engine: "external", difficulty: null, custom: null, seed: null });

/** A built-in preset or custom; the catalog has already resolved the default. */
function readDifficulty(engine: string, value: unknown): AIDifficulty | typeof CUSTOM_DIFFICULTY {
  if (value === CUSTOM_DIFFICULTY || isAIDifficulty(value)) return value;
  throw new TypeError("AI engine " + engine + " resolved an unsupported difficulty: " + String(value));
}

/**
 * Describes an AI player for snapshots and game summaries from the options a
 * built-in engine validated: difficulty with its default, custom parameters
 * with their defaults, and the seed. An engine from aiProviders is reported as
 * external without its options.
 */
export function describeAIPlayer(engine: string, builtIn: boolean, options: object): AIPlayerSummary {
  if (!builtIn) return EXTERNAL;
  const seed = "seed" in options && typeof options.seed === "number" ? options.seed : null;
  const difficulty: unknown = "difficulty" in options ? options.difficulty : undefined;
  const custom: unknown = "custom" in options ? options.custom : undefined;
  switch (engine) {
    case "alphabeta":
      return Object.freeze({
        engine,
        difficulty: readDifficulty(engine, difficulty),
        custom: difficulty === CUSTOM_DIFFICULTY ? readAlphaBetaCustom(custom) : null,
        seed,
      });
    case "mcts":
      return Object.freeze({
        engine,
        difficulty: readDifficulty(engine, difficulty),
        custom: difficulty === CUSTOM_DIFFICULTY ? readMCTSCustom(custom) : null,
        seed,
      });
    case "random":
      return Object.freeze({ engine, difficulty: null, custom: null, seed });
    default:
      // A new built-in engine needs a summary shape before games can use it.
      throw new Error("No AI player summary for the built-in engine " + engine);
  }
}

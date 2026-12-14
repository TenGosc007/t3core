/** Built-in engine IDs, the external engine marker and the description of an AI player. */
import type { AIDifficulty } from "@/ai/difficulty";

/**
 * IDs of the engines that ship with t3core, by name. Internal code compares
 * and configures engines through these members; `BUILTIN_PROVIDERS` registers
 * the engines in this order. Contract tests keep the list in sync with the
 * public `AIConfig` and `AIPlayerSummary` types.
 */
export const BUILTIN_ENGINE = Object.freeze({
  ALPHA_BETA: "alphabeta",
  MCTS: "mcts",
  RANDOM: "random",
} as const);

/** ID of a built-in engine. */
export type BuiltinEngineId = (typeof BUILTIN_ENGINE)[keyof typeof BUILTIN_ENGINE];

/** How snapshots and summaries describe an engine registered through aiProviders. */
const EXTERNAL_ENGINE = "external";

/**
 * Configuration of a built-in AI player after defaults are applied, or
 * `engine: "external"` for an engine registered through aiProviders, whose
 * options are not exposed. Plain data: numbers, strings and null.
 */
export type AIPlayerSummary =
  | {
    /** Built-in alpha-beta search. */
    readonly engine: "alphabeta";
    /** Preset, with the default filled in, or custom. */
    readonly difficulty: AIDifficulty | "custom";
    /** Parameters of the custom difficulty, defaults filled in; null for presets. */
    readonly custom: { readonly maxDepth: number; readonly mistakeRate: number } | null;
    /** Seed from the configuration; null when omitted (Math.random). */
    readonly seed: number | null;
  }
  | {
    /** Built-in Monte Carlo tree search. */
    readonly engine: "mcts";
    /** Preset, with the default filled in, or custom. */
    readonly difficulty: AIDifficulty | "custom";
    /** Parameters of the custom difficulty, defaults filled in; null for presets. */
    readonly custom: { readonly iterations: number; readonly exploration: number } | null;
    /** Seed from the configuration; null when omitted (Math.random). */
    readonly seed: number | null;
  }
  | {
    /** Built-in uniform random selection, which has no difficulty. */
    readonly engine: "random";
    readonly difficulty: null;
    readonly custom: null;
    /** Seed from the configuration; null when omitted (Math.random). */
    readonly seed: number | null;
  }
  | {
    /** An engine from aiProviders; its ID and options are not exposed. */
    readonly engine: "external";
    readonly difficulty: null;
    readonly custom: null;
    readonly seed: null;
  };

/** The description of every engine from aiProviders: one frozen object shared by all sessions. */
export const EXTERNAL_PLAYER: AIPlayerSummary = Object.freeze({
  engine: EXTERNAL_ENGINE, difficulty: null, custom: null, seed: null,
});

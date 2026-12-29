/** Built-in engine IDs with their guard, the description of external engines and of an AI player. */
import type { AIDifficulty } from "@/ai/difficulty";

/**
 * IDs of the engines that ship with t3core, by name. Internal code compares
 * and configures engines through these members; `BUILTIN_PROVIDERS` registers
 * the engines in this order. Contract tests keep them in sync with the public
 * `AIEngineId`, `AIConfig` and `AIPlayerSummary` types. Consumers use the
 * string IDs; `AI_ENGINE_IDS` lists them.
 */
export const BUILTIN_ENGINE = Object.freeze({
  ALPHA_BETA: "alphabeta",
  MCTS: "mcts",
  RANDOM: "random",
} as const);

/**
 * IDs of the engines built into t3core, in the order capabilities list them.
 * Frozen. Engines registered through aiProviders are not listed: read
 * `TicTacToe.getCapabilities({ variant, aiProviders }).aiEngines` for every
 * engine a game can use, with its difficulties and options.
 */
export const AI_ENGINE_IDS = Object.freeze([
  BUILTIN_ENGINE.ALPHA_BETA, BUILTIN_ENGINE.MCTS, BUILTIN_ENGINE.RANDOM,
] as const);

/** ID of an engine built into t3core; see {@link AI_ENGINE_IDS}. */
export type AIEngineId = (typeof AI_ENGINE_IDS)[number];

const engineIds: ReadonlySet<string> = new Set(AI_ENGINE_IDS);

/**
 * Checks untrusted data, such as saved settings or a CLI flag, for a built-in
 * engine ID. IDs of engines registered through aiProviders return false.
 * @param value - Any value.
 * @returns Whether `value` is one of {@link AI_ENGINE_IDS}.
 */
export function isAIEngineId(value: unknown): value is AIEngineId {
  return typeof value === "string" && engineIds.has(value);
}

/** How snapshots and summaries describe an engine registered through aiProviders. */
const EXTERNAL_ENGINE = "external";

/** The settings an engine from aiProviders declares in its metadata, after defaults are applied. */
export type AIPlayerConfiguration = {
  /** Null for an engine without difficulties. */
  readonly difficulty: string | null;
  /** Null unless difficulty is custom. */
  readonly custom: Readonly<Record<string, number>> | null;
  /** Null when omitted or when the engine does not declare acceptsSeed. */
  readonly seed: number | null;
};

/**
 * Configuration of a built-in AI player after defaults are applied, or
 * `engine: "external"` for an engine registered through aiProviders, with its
 * registration ID and the settings its metadata declares. Plain JSON data.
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
    /** An engine from aiProviders; other options than configuration are not exposed. */
    readonly engine: "external";
    /** Always null, like custom and seed: read them from configuration. */
    readonly difficulty: null;
    readonly custom: null;
    readonly seed: null;
    /**
     * ID of the aiProviders registration. Present in every snapshot this
     * version creates; missing from snapshots stored by t3core 3.0.
     */
    readonly provider?: string;
    /**
     * Present in every snapshot this version creates; missing from snapshots
     * stored by t3core 4.1 and older.
     */
    readonly configuration?: AIPlayerConfiguration;
  };

/**
 * An external engine without its provider ID, shared by all sessions created
 * without the facade, which do not know the registration. The facade
 * describes each engine with externalPlayer().
 */
export const EXTERNAL_PLAYER: AIPlayerSummary = Object.freeze({
  engine: EXTERNAL_ENGINE, difficulty: null, custom: null, seed: null,
});

/** The description of an engine from aiProviders: a new frozen object with its registration and settings. */
export function externalPlayer(provider: string, configuration: AIPlayerConfiguration): AIPlayerSummary {
  return Object.freeze({ ...EXTERNAL_PLAYER, provider, configuration: Object.freeze({ ...configuration }) });
}

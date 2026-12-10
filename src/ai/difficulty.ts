import type { PlayerSymbol } from "@/game/types/Symbol.types";

/**
 * Built-in alpha-beta difficulty levels, ordered from easiest to strongest.
 * Frozen; the single source of truth for the provider metadata, option
 * validation and the `AIDifficulty` type.
 */
export const AI_DIFFICULTIES = Object.freeze(["easy", "normal", "hard", "expert"] as const);

/**
 * Name of the custom difficulty, whose parameters come from the configuration.
 * Reserved for every provider: it is never part of a provider's difficulties list.
 */
export const CUSTOM_DIFFICULTY = "custom";

/** Built-in alpha-beta difficulty level; see {@link AI_DIFFICULTIES} for the order. */
export type AIDifficulty = (typeof AI_DIFFICULTIES)[number];

/** Named difficulty levels for internal callers and tests. */
export const AIDifficulty = Object.freeze({
  /**
   * Casual level. Searches only its own move (depth 1), so it takes an
   * immediate win but does not look ahead to block, and plays ~30% random moves.
   */
  EASY: "easy",

  /**
   * Middle level and the facade default. Searches two plies, so it wins and
   * blocks immediate threats, and plays ~15% random moves.
   */
  NORMAL: "normal",

  /**
   * Strong level. Searches four plies and plays ~10% random moves, so it
   * stays beatable.
   */
  HARD: "hard",

  /**
   * Strongest level. Searches without a depth limit or random moves, so it is
   * unbeatable on 3x3.
   */
  EXPERT: "expert",
} as const satisfies Record<string, AIDifficulty>);

const difficulties: ReadonlySet<string> = new Set(AI_DIFFICULTIES);

/**
 * Checks untrusted data, such as a menu selection, saved settings or a CLI
 * flag, for a built-in alpha-beta difficulty.
 * @param value - Any value.
 * @returns Whether `value` is one of {@link AI_DIFFICULTIES}.
 */
export function isAIDifficulty(value: unknown): value is AIDifficulty {
  return typeof value === "string" && difficulties.has(value);
}

/** Internal options for the stateless `getBestMove` helper. */
export type AIOptions = {
  /** Helper default: `hard`. The public facade's alpha-beta provider defaults to `normal`. */
  difficulty?: AIDifficulty;

  /**
   * Symbol the AI plays. Defaults to `game.currentPlayer`. If supplied, it must
   * match the current player; otherwise `getBestMove` returns `invalid_state`.
   */
  symbol?: PlayerSymbol;

  /**
   * Symbol the opponent plays. Inferred from the board when omitted (the first
   * symbol on the board that differs from `symbol`). Required only when the AI
   * moves first on an empty board — in that case the opponent has not appeared
   * on the board yet and the symbol cannot be inferred.
   */
  opponentSymbol?: PlayerSymbol;

  /**
   * Optional seed for the internal RNG. When omitted, `Math.random` is used.
   * Provide a seed for reproducible behavior in tests.
   */
  seed?: number;
};

/** Result of an AI move computation. */
export type AIMoveResult =
  | { status: "success"; index: number }
  | { status: "no_moves" }
  | { status: "invalid_state" };

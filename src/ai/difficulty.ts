/**
 * Difficulty levels of the built-in alpha-beta and MCTS engines, ordered from
 * easiest to strongest.
 * Frozen; the single source of truth for the provider metadata, option
 * validation and the `AIDifficulty` type.
 */
export const AI_DIFFICULTIES = Object.freeze(["easy", "normal", "hard", "expert"] as const);

/**
 * Name of the custom difficulty, whose parameters come from the configuration.
 * Reserved for every provider: it is never part of a provider's difficulties list.
 */
export const CUSTOM_DIFFICULTY = "custom";

/** Built-in alpha-beta or MCTS difficulty level; see {@link AI_DIFFICULTIES} for the order. */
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
   * Strong level. Searches four plies on 3x3 and ultimate-9x9, or three plies
   * that also read threats on the n-in-a-row boards. Where symbols vanish it
   * reads threats too, four plies on 3x3 and three on 5x5 and 7x7. Plays ~10%
   * random moves, so it stays beatable.
   */
  HARD: "hard",

  /**
   * Strongest level, without random moves. Searches without a depth limit on
   * 3x3, where it is unbeatable, six plies on 5x5 and ultimate-9x9, five on
   * 7x7 and four on 15x15. Where symbols vanish it plays perfectly on 3x3 and
   * searches five plies on 5x5 and four on 7x7.
   */
  EXPERT: "expert",
} as const satisfies Record<string, AIDifficulty>);

const difficulties: ReadonlySet<string> = new Set(AI_DIFFICULTIES);

/**
 * Checks untrusted data, such as a menu selection, saved settings or a CLI
 * flag, for a built-in alpha-beta or MCTS difficulty.
 * @param value - Any value.
 * @returns Whether `value` is one of {@link AI_DIFFICULTIES}.
 */
export function isAIDifficulty(value: unknown): value is AIDifficulty {
  return typeof value === "string" && difficulties.has(value);
}

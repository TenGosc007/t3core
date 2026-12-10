import type { AIDifficulty } from "@/ai/difficulty";
import type { AICustomParameters } from "@/ai/providers/types";

/** Search settings of one alpha-beta level. */
export type AlphaBetaSettings = {
  readonly maxDepth: number;
  readonly mistakeRate: number;
  readonly deterministicTieBreak: boolean;
};

/**
 * Parameters of the custom alpha-beta difficulty, selected with
 * `difficulty: "custom"`. Omitted values use the normal preset. On classic-3x3,
 * maxDepth is an integer from 1 to 9 (9 is a full search) and mistakeRate is
 * the probability of a random move, from 0 to 1.
 */
export type AlphaBetaCustomOptions = {
  /** Search depth in plies; an integer from 1 to 9 on classic-3x3. Defaults to 2. */
  readonly maxDepth?: number;
  /** Probability of a random move instead of a searched one, from 0 to 1. Defaults to 0.15. */
  readonly mistakeRate?: number;
};

/** Custom parameters after the catalog has filled defaults and checked ranges. */
export type AlphaBetaCustomSettings = Required<AlphaBetaCustomOptions>;

/**
 * Per-difficulty knobs for the Alfa-Beta engine.
 * - `maxDepth` caps the Alfa-Beta search.
 * - `mistakeRate` is the probability of a random move (0..1).
 * - `deterministicTieBreak` — `true` picks the first move by move order
 *   (deterministic); `false` picks randomly among tied best moves.
 *
 * `Record<AIDifficulty, ...>` is a closed type — adding a new difficulty level
 * to {@link AIDifficulty} forces a compile error here until a config entry is
 * provided.
 */
export const ALPHA_BETA_CONFIG: Readonly<Record<AIDifficulty, AlphaBetaSettings>> = Object.freeze({
  easy: { maxDepth: 1, mistakeRate: 0.3, deterministicTieBreak: false },
  normal: { maxDepth: 2, mistakeRate: 0.15, deterministicTieBreak: false },
  hard: { maxDepth: 4, mistakeRate: 0.1, deterministicTieBreak: true },
  // Nine plies cover every 3x3 game, so this is a full search. Ties are exact
  // because each root move is searched with a full window; a random choice
  // among equally scored moves keeps games varied without weakening play.
  expert: { maxDepth: 9, mistakeRate: 0, deterministicTieBreak: false },
});

/**
 * Ranges of the custom difficulty on classic 3x3, published as provider metadata.
 * Defaults come from the normal preset; nine plies cover every 3x3 game.
 */
export const ALPHA_BETA_CUSTOM_PARAMETERS: AICustomParameters = Object.freeze({
  maxDepth: Object.freeze({ type: "integer", min: 1, max: 9, default: ALPHA_BETA_CONFIG.normal.maxDepth }),
  mistakeRate: Object.freeze({ type: "number", min: 0, max: 1, default: ALPHA_BETA_CONFIG.normal.mistakeRate }),
});

/** Settings of the custom difficulty; ties are broken randomly, as in the normal preset. */
export function customAlphaBetaSettings({ maxDepth, mistakeRate }: AlphaBetaCustomSettings): AlphaBetaSettings {
  return Object.freeze({ maxDepth, mistakeRate, deterministicTieBreak: false });
}

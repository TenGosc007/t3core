import type { AIDifficulty } from "@/ai/difficulty";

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
export const ALPHA_BETA_CONFIG: Readonly<Record<
  AIDifficulty,
  { readonly maxDepth: number; readonly mistakeRate: number; readonly deterministicTieBreak: boolean }
>> = Object.freeze({
  easy: { maxDepth: 1, mistakeRate: 0.3, deterministicTieBreak: false },
  normal: { maxDepth: 2, mistakeRate: 0.15, deterministicTieBreak: false },
  hard: { maxDepth: 4, mistakeRate: 0.1, deterministicTieBreak: true },
  // Nine plies cover every 3x3 game, so this is a full search. Ties are exact
  // because each root move is searched with a full window; a random choice
  // among equally scored moves keeps games varied without weakening play.
  perfect: { maxDepth: 9, mistakeRate: 0, deterministicTieBreak: false },
});

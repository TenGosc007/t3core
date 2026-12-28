import type { HeuristicSettings } from "./heuristicSearch";
import type { AIDifficulty } from "@/ai/difficulty";
import type { AICustomParameters } from "@/ai/providers/types";
import type { VariantId } from "@/game/contracts";

import { VARIANT } from "@/game/constants";

/** Search settings of one alpha-beta level. */
export type AlphaBetaSettings = {
  readonly maxDepth: number;
  readonly mistakeRate: number;
  readonly deterministicTieBreak: boolean;
};

/**
 * Parameters of the custom alpha-beta difficulty, selected with
 * `difficulty: "custom"`. Omitted values use the variant's normal preset.
 * maxDepth is an integer from 1 to 9 on classic-3x3 (9 is a full search), 1 to 9
 * on four-in-row-5x5, 1 to 6 on five-in-row-7x7, 1 to 4 on gomoku-15x15,
 * 1 to 6 on ultimate-9x9, 1 to 17 on vanishing-3x3 (17 finds every forced win),
 * 1 to 6 on vanishing-5x5 and 1 to 4 on vanishing-7x7.
 * mistakeRate is the
 * probability of a random move, from 0 to 1.
 */
export type AlphaBetaCustomOptions = {
  /** Search depth in plies; its range depends on the variant. Defaults to 2. */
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

/** Variants searched with a depth limit and a line heuristic instead of a full search. */
export type HeuristicVariantId =
  Exclude<VariantId, typeof VARIANT.CLASSIC_3X3 | typeof VARIANT.ULTIMATE_9X9 | VanishingVariantId>;

/** Variants where a player's oldest symbol vanishes. */
export type VanishingVariantId =
  typeof VARIANT.VANISHING_3X3 | typeof VARIANT.VANISHING_5X5 | typeof VARIANT.VANISHING_7X7;

/**
 * Per-difficulty knobs on the larger boards, where a full search is impossible.
 * Lower levels also score positions more simply: easy and normal count only
 * line weights, hard and expert also read threats. Depth and the one-cell field
 * of view bound the work of a calculation to a few tens of milliseconds, and
 * to about 0.1 s for expert on 15x15.
 */
export const HEURISTIC_CONFIG: Readonly<Record<HeuristicVariantId, Readonly<Record<AIDifficulty, HeuristicSettings>>>> =
  Object.freeze({
    [VARIANT.FOUR_IN_ROW_5X5]: Object.freeze({
      easy: { maxDepth: 1, mistakeRate: 0.3, deterministicTieBreak: false, radius: 1, threats: false },
      normal: { maxDepth: 2, mistakeRate: 0.15, deterministicTieBreak: false, radius: 1, threats: false },
      hard: { maxDepth: 3, mistakeRate: 0.1, deterministicTieBreak: true, radius: 1, threats: true },
      expert: { maxDepth: 6, mistakeRate: 0, deterministicTieBreak: false, radius: 1, threats: true },
    }),
    [VARIANT.FIVE_IN_ROW_7X7]: Object.freeze({
      easy: { maxDepth: 1, mistakeRate: 0.3, deterministicTieBreak: false, radius: 1, threats: false },
      normal: { maxDepth: 2, mistakeRate: 0.15, deterministicTieBreak: false, radius: 1, threats: false },
      hard: { maxDepth: 3, mistakeRate: 0.1, deterministicTieBreak: true, radius: 1, threats: true },
      expert: { maxDepth: 5, mistakeRate: 0, deterministicTieBreak: false, radius: 1, threats: true },
    }),
    [VARIANT.GOMOKU_15X15]: Object.freeze({
      easy: { maxDepth: 1, mistakeRate: 0.3, deterministicTieBreak: false, radius: 1, threats: false },
      normal: { maxDepth: 2, mistakeRate: 0.15, deterministicTieBreak: false, radius: 1, threats: false },
      hard: { maxDepth: 3, mistakeRate: 0.1, deterministicTieBreak: true, radius: 1, threats: true },
      expert: { maxDepth: 4, mistakeRate: 0, deterministicTieBreak: false, radius: 1, threats: true },
    }),
  });

/** Whether a variant is searched with {@link HEURISTIC_CONFIG}. */
export function isHeuristicVariant(id: string | undefined): id is HeuristicVariantId {
  return id !== undefined && Object.prototype.hasOwnProperty.call(HEURISTIC_CONFIG, id);
}

/**
 * Deepest custom search per larger board. The search is synchronous and cannot
 * be interrupted, so each limit is the deepest level whose slowest measured
 * move stayed within about a quarter of a second; one level deeper took
 * about 0.4 s on 5x5, up to 1.6 s on 7x7 and up to 1.1 s on 15x15.
 */
const HEURISTIC_MAX_DEPTH: Readonly<Record<HeuristicVariantId, number>> = Object.freeze({
  [VARIANT.FOUR_IN_ROW_5X5]: 9,
  [VARIANT.FIVE_IN_ROW_7X7]: 6,
  [VARIANT.GOMOKU_15X15]: 4,
});

/** Custom difficulty ranges on a larger board, with defaults from the normal preset. */
export function heuristicCustomParameters(
  variant: HeuristicVariantId, maxDepth = HEURISTIC_MAX_DEPTH[variant],
): AICustomParameters {
  const { normal } = HEURISTIC_CONFIG[variant];
  return Object.freeze({
    maxDepth: Object.freeze({ type: "integer", min: 1, max: maxDepth, default: normal.maxDepth }),
    mistakeRate: Object.freeze({ type: "number", min: 0, max: 1, default: normal.mistakeRate }),
  });
}

/**
 * Per-difficulty knobs on ultimate-9x9. Most moves have at most nine replies,
 * but a move that points to a closed small board allows every open one, so the
 * slowest positions of a game decide the depth.
 */
export const ULTIMATE_CONFIG: Readonly<Record<AIDifficulty, AlphaBetaSettings>> = Object.freeze({
  easy: { maxDepth: 1, mistakeRate: 0.3, deterministicTieBreak: false },
  normal: { maxDepth: 2, mistakeRate: 0.15, deterministicTieBreak: false },
  hard: { maxDepth: 4, mistakeRate: 0.1, deterministicTieBreak: true },
  expert: { maxDepth: 6, mistakeRate: 0, deterministicTieBreak: false },
});

/** Custom difficulty ranges on ultimate-9x9, with defaults from the normal preset. */
export function ultimateCustomParameters(maxDepth: number): AICustomParameters {
  const { normal } = ULTIMATE_CONFIG;
  return Object.freeze({
    maxDepth: Object.freeze({ type: "integer", min: 1, max: maxDepth, default: normal.maxDepth }),
    mistakeRate: Object.freeze({ type: "number", min: 0, max: 1, default: normal.mistakeRate }),
  });
}

/** Easy and normal on every vanishing board; they do not read threats, as on the larger boards. */
const vanishingBasics = (radius: number) => ({
  easy: { maxDepth: 1, mistakeRate: 0.3, deterministicTieBreak: false, radius, threats: false },
  normal: { maxDepth: 2, mistakeRate: 0.15, deterministicTieBreak: false, radius, threats: false },
});

/**
 * Per-difficulty knobs where symbols vanish. On 3x3 no forced win is longer
 * than 17 plies, so expert finds every one of them and plays perfectly. The
 * larger boards never fill up, so the search stays as wide late in a game as
 * in the middle, and expert searches less deep than on the same board without vanishing.
 */
export const VANISHING_CONFIG: Readonly<Record<VanishingVariantId, Readonly<Record<AIDifficulty, HeuristicSettings>>>> =
  Object.freeze({
    [VARIANT.VANISHING_3X3]: Object.freeze({
      ...vanishingBasics(2),
      hard: { maxDepth: 4, mistakeRate: 0.1, deterministicTieBreak: true, radius: 2, threats: true },
      expert: { maxDepth: 17, mistakeRate: 0, deterministicTieBreak: false, radius: 2, threats: true },
    }),
    [VARIANT.VANISHING_5X5]: Object.freeze({
      ...vanishingBasics(1),
      hard: { maxDepth: 3, mistakeRate: 0.1, deterministicTieBreak: true, radius: 1, threats: true },
      expert: { maxDepth: 5, mistakeRate: 0, deterministicTieBreak: false, radius: 1, threats: true },
    }),
    [VARIANT.VANISHING_7X7]: Object.freeze({
      ...vanishingBasics(1),
      hard: { maxDepth: 3, mistakeRate: 0.1, deterministicTieBreak: true, radius: 1, threats: true },
      expert: { maxDepth: 4, mistakeRate: 0, deterministicTieBreak: false, radius: 1, threats: true },
    }),
  });

/** Whether a variant is searched with {@link VANISHING_CONFIG}. */
export function isVanishingVariant(id: string | undefined): id is VanishingVariantId {
  return id !== undefined && Object.prototype.hasOwnProperty.call(VANISHING_CONFIG, id);
}

/** Custom difficulty ranges where symbols vanish, with defaults from the normal preset. */
export function vanishingCustomParameters(variant: VanishingVariantId, maxDepth: number): AICustomParameters {
  const { normal } = VANISHING_CONFIG[variant];
  return Object.freeze({
    maxDepth: Object.freeze({ type: "integer", min: 1, max: maxDepth, default: normal.maxDepth }),
    mistakeRate: Object.freeze({ type: "number", min: 0, max: 1, default: normal.mistakeRate }),
  });
}

/** Custom settings where symbols vanish: those of the larger boards with the variant's field of view. */
export function customVanishingSettings(variant: VanishingVariantId, custom: AlphaBetaCustomSettings): HeuristicSettings {
  return Object.freeze({ ...customHeuristicSettings(custom), radius: VANISHING_CONFIG[variant].normal.radius });
}

/** Custom difficulty ranges by variant, published as provider metadata. */
export const ALPHA_BETA_VARIANT_PARAMETERS: Readonly<Record<VariantId, AICustomParameters>> = Object.freeze({
  [VARIANT.CLASSIC_3X3]: ALPHA_BETA_CUSTOM_PARAMETERS,
  [VARIANT.FOUR_IN_ROW_5X5]: heuristicCustomParameters(VARIANT.FOUR_IN_ROW_5X5),
  [VARIANT.FIVE_IN_ROW_7X7]: heuristicCustomParameters(VARIANT.FIVE_IN_ROW_7X7),
  [VARIANT.GOMOKU_15X15]: heuristicCustomParameters(VARIANT.GOMOKU_15X15),
  [VARIANT.ULTIMATE_9X9]: ultimateCustomParameters(6),
  [VARIANT.VANISHING_3X3]: vanishingCustomParameters(VARIANT.VANISHING_3X3, 17),
  [VARIANT.VANISHING_5X5]: vanishingCustomParameters(VARIANT.VANISHING_5X5, 6),
  [VARIANT.VANISHING_7X7]: vanishingCustomParameters(VARIANT.VANISHING_7X7, 4),
});

/** Custom settings on a larger board: random tie-breaks, a one-cell field of view and threat reading. */
export function customHeuristicSettings({ maxDepth, mistakeRate }: AlphaBetaCustomSettings): HeuristicSettings {
  return Object.freeze({ maxDepth, mistakeRate, deterministicTieBreak: false, radius: 1, threats: true });
}

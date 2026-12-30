/** Runtime lists of player symbols, variant IDs and the reasons of a result, for validating external input. */
import type { DrawReason, ForfeitReason, PlayerSymbol, VariantId, WinReason } from "./contracts";

/** Both player symbols, in turn order: O always starts. Frozen; contract tests keep it in sync with PlayerSymbol. */
export const PLAYER_SYMBOLS = Object.freeze(["O", "X"] as const satisfies readonly PlayerSymbol[]);

/**
 * Variant IDs by name, for internal code that selects, configures or
 * dispatches on a variant. Consumers use the string IDs; `VARIANT_IDS` lists
 * them in catalog order.
 */
export const VARIANT = Object.freeze({
  CLASSIC_3X3: "classic-3x3",
  FOUR_IN_ROW_5X5: "four-in-row-5x5",
  FIVE_IN_ROW_7X7: "five-in-row-7x7",
  GOMOKU_15X15: "gomoku-15x15",
  ULTIMATE_9X9: "ultimate-9x9",
  VANISHING_3X3: "vanishing-3x3",
  VANISHING_5X5: "vanishing-5x5",
  VANISHING_7X7: "vanishing-7x7",
} as const satisfies Record<string, VariantId>);

/**
 * Every implemented variant ID. Frozen; contract tests keep it in sync with
 * VariantId and the rule catalog. Pass an ID to `TicTacToe.getCapabilities()`
 * for its dimensions, modes and AI engines.
 */
export const VARIANT_IDS = Object.freeze([
  VARIANT.CLASSIC_3X3, VARIANT.FOUR_IN_ROW_5X5, VARIANT.FIVE_IN_ROW_7X7, VARIANT.GOMOKU_15X15,
  VARIANT.ULTIMATE_9X9, VARIANT.VANISHING_3X3, VARIANT.VANISHING_5X5, VARIANT.VANISHING_7X7,
] as const satisfies readonly VariantId[]);

/** Every reason forfeit() accepts. Frozen; contract tests keep it in sync with ForfeitReason. */
export const FORFEIT_REASONS = Object.freeze([
  "resignation", "timeout", "abandonment",
] as const satisfies readonly ForfeitReason[]);

/** Every reason of a win: a line, then the forfeits. Frozen; contract tests keep it in sync with WinReason. */
export const WIN_REASONS = Object.freeze(["line", ...FORFEIT_REASONS] as const satisfies readonly WinReason[]);

/** Every reason of a draw. Frozen; contract tests keep it in sync with DrawReason. */
export const DRAW_REASONS = Object.freeze(["position", "agreement"] as const satisfies readonly DrawReason[]);

const symbols: ReadonlySet<string> = new Set(PLAYER_SYMBOLS);
const variants: ReadonlySet<string> = new Set(VARIANT_IDS);
const forfeitReasons: ReadonlySet<string> = new Set(FORFEIT_REASONS);
const winReasons: ReadonlySet<string> = new Set(WIN_REASONS);
const drawReasons: ReadonlySet<string> = new Set(DRAW_REASONS);

/**
 * Checks untrusted data, such as a network message, for a reason that forfeit() accepts.
 * @param value - Any value.
 * @returns Whether `value` is one of {@link FORFEIT_REASONS}.
 */
export function isForfeitReason(value: unknown): value is ForfeitReason {
  return typeof value === "string" && forfeitReasons.has(value);
}

/**
 * Checks untrusted data, such as a stored result, for the reason of a win.
 * @param value - Any value.
 * @returns Whether `value` is one of {@link WIN_REASONS}.
 */
export function isWinReason(value: unknown): value is WinReason {
  return typeof value === "string" && winReasons.has(value);
}

/**
 * Checks untrusted data, such as a stored result, for the reason of a draw.
 * @param value - Any value.
 * @returns Whether `value` is one of {@link DRAW_REASONS}.
 */
export function isDrawReason(value: unknown): value is DrawReason {
  return typeof value === "string" && drawReasons.has(value);
}

/**
 * Checks untrusted data, such as saved settings or a CLI flag, for a player symbol.
 * @param value - Any value.
 * @returns Whether `value` is one of {@link PLAYER_SYMBOLS}.
 */
export function isPlayerSymbol(value: unknown): value is PlayerSymbol {
  return typeof value === "string" && symbols.has(value);
}

/**
 * Checks untrusted data for an implemented variant ID, before calling
 * `getCapabilities()` or the constructor, which throw for unknown IDs.
 * @param value - Any value.
 * @returns Whether `value` is one of {@link VARIANT_IDS}.
 */
export function isVariantId(value: unknown): value is VariantId {
  return typeof value === "string" && variants.has(value);
}

/** The symbol of the other player. */
export function otherSymbol(symbol: PlayerSymbol): PlayerSymbol {
  return symbol === "O" ? "X" : "O";
}

import type { GameStrategy } from "./strategies.types";

import { VARIANT } from "@/game/constants";

import { classic3x3Strategy } from "./variants/classic3x3";
import { fiveInRow7x7Strategy, fourInRow5x5Strategy, gomoku15x15Strategy } from "./variants/nInRow";
import { ultimateStrategy } from "./variants/ultimate";
import { vanishing3x3Strategy, vanishing5x5Strategy, vanishing7x7Strategy } from "./variants/vanishing";

/** Internal immutable catalog; tests may supply an isolated catalog. */
const GAME_STRATEGIES: ReadonlyMap<string, GameStrategy> = new Map([
  [VARIANT.CLASSIC_3X3, classic3x3Strategy],
  [VARIANT.FOUR_IN_ROW_5X5, fourInRow5x5Strategy],
  [VARIANT.FIVE_IN_ROW_7X7, fiveInRow7x7Strategy],
  [VARIANT.GOMOKU_15X15, gomoku15x15Strategy],
  [VARIANT.ULTIMATE_9X9, ultimateStrategy],
  [VARIANT.VANISHING_3X3, vanishing3x3Strategy],
  [VARIANT.VANISHING_5X5, vanishing5x5Strategy],
  [VARIANT.VANISHING_7X7, vanishing7x7Strategy],
]);

/** Rules of every implemented variant in catalog order; tests may supply an isolated catalog. */
export function listGameStrategies(
  strategies: ReadonlyMap<string, GameStrategy> = GAME_STRATEGIES,
): readonly GameStrategy[] {
  return [...strategies.values()];
}

export function resolveGameStrategy(
  options: { readonly variant?: string },
  strategies: ReadonlyMap<string, GameStrategy> = GAME_STRATEGIES,
): GameStrategy {
  const variant = options.variant ?? VARIANT.CLASSIC_3X3;
  const strategy = strategies.get(variant);
  if (!strategy) throw new RangeError("Unsupported game variant: " + variant);
  return strategy;
}

import type { GameStrategy } from "./strategies.types";

import { classic3x3Strategy } from "./variants/classic3x3";
import { fiveInRow7x7Strategy, fourInRow5x5Strategy, gomoku15x15Strategy } from "./variants/nInRow";

/** Internal immutable catalog; tests may supply an isolated catalog. */
const GAME_STRATEGIES: ReadonlyMap<string, GameStrategy> = new Map([
  ["classic-3x3", classic3x3Strategy],
  ["four-in-row-5x5", fourInRow5x5Strategy],
  ["five-in-row-7x7", fiveInRow7x7Strategy],
  ["gomoku-15x15", gomoku15x15Strategy],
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
  const variant = options.variant ?? "classic-3x3";
  const strategy = strategies.get(variant);
  if (!strategy) throw new RangeError("Unsupported game variant: " + variant);
  return strategy;
}

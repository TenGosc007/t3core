import type { GameMove, GameStatus, VanishingState } from "./contracts";
import type { GameStrategy } from "@/strategies/strategies.types";

const NOTHING_VANISHES: VanishingState = Object.freeze({ O: null, X: null });

/**
 * The symbols that vanish next in the position `moves` lead to: none once the
 * game has ended, and null for a variant where symbols stay.
 */
export function readVanishing(
  { getVanishing }: GameStrategy, { status }: GameStatus, moves: readonly GameMove[],
): VanishingState | null {
  if (getVanishing === undefined) return null;
  return status === "running" ? getVanishing(moves) : NOTHING_VANISHES;
}

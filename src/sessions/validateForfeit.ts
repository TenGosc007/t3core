import type { SessionIdentity } from "./state/types";

import { isForfeitReason, isPlayerSymbol } from "@/game/constants";

/**
 * Guards the arguments of forfeit(), which often come from a network message.
 * In singleplayer only the human can forfeit: a win by resignation of the AI
 * would be a result that nobody played for.
 */
export function validateForfeit(player: unknown, reason: unknown, identity: SessionIdentity): void {
  if (typeof player !== "string") throw new TypeError("The forfeiting player must be a string.");
  if (!isPlayerSymbol(player)) throw new RangeError("Unsupported player: " + player + ". Use O or X.");
  if (identity.mode === "singleplayer" && player !== identity.humanSymbol) {
    throw new RangeError("Only the human player can forfeit in singleplayer, got: " + player + ".");
  }
  if (typeof reason !== "string") throw new TypeError("Forfeit reason must be a string.");
  if (!isForfeitReason(reason)) throw new RangeError("Unsupported forfeit reason: " + reason);
}

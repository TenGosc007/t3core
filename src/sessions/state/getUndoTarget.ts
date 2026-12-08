import type { SessionIdentity } from "./types";
import type { Game } from "@/game/Game";

const NO_TARGETS: readonly [] = Object.freeze([]);

/**
 * Lists the move counts that undo can restore, oldest first. History indices
 * count plies from the empty position; O always moves first.
 * PvP and AI-vs-AI can restore every earlier ply. Singleplayer restores only
 * positions where the human is to move, so an AI opening alone is never a target.
 */
export function getUndoTargets(game: Game, identity: SessionIdentity): readonly number[] {
  const count = game.board.filter((field) => typeof field === "string").length;
  const targets: number[] = [];
  for (let ply = 0; ply < count; ply++) {
    const toMove = ply % 2 === 0 ? "O" : "X";
    if (identity.mode !== "singleplayer" || toMove === identity.humanSymbol) targets.push(ply);
  }
  return targets.length === 0 ? NO_TARGETS : Object.freeze(targets);
}

/**
 * The target of a single undo(): the latest restorable position. In singleplayer
 * this is the position before the last human move, whether or not AI replied.
 */
export function getUndoTarget(game: Game, identity: SessionIdentity): number | null {
  const targets = getUndoTargets(game, identity);
  return targets[targets.length - 1] ?? null;
}

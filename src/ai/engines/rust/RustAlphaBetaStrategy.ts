import type { AlphaBetaStrategyOptions } from "@/ai/engines/alphabeta/AlphaBetaStrategy";
import type { AlphaBetaSettings } from "@/ai/engines/alphabeta/config";
import type { MoveContext, MoveStrategy } from "@/ai/types";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { PlayerSymbol } from "@/game/types/Symbol.types";

import { AIDifficulty, CUSTOM_DIFFICULTY } from "@/ai/difficulty";
import { ALPHA_BETA_CONFIG, customAlphaBetaSettings } from "@/ai/engines/alphabeta/config";
import { MOVE_ORDER_3X3 } from "@/ai/engines/alphabeta/moveOrder";
import { mulberry32, pickRandom } from "@/ai/rng";
import { MoveStrategyError } from "@/ai/types";
import { VARIANT } from "@/game/constants";

import { loadEngine } from "./loadEngine";

/** The board as the Rust engine reads it: 0 empty, 1 the AI, 2 its opponent. */
function encodeBoard(board: BoardSnapshot, aiSymbol: PlayerSymbol): Uint8Array {
  return Uint8Array.from(board, (field) => typeof field !== "string" ? 0 : field === aiSymbol ? 1 : 2);
}

/**
 * Alpha-beta whose search runs in Rust. Levels, mistakes and tie-breaks stay in
 * TypeScript and use the random generator in the same order as
 * `AlphaBetaStrategy`, so both play the same moves from the same seed.
 */
export class RustAlphaBetaStrategy implements MoveStrategy {
  private readonly _settings: AlphaBetaSettings;
  private readonly _rng: () => number;

  constructor(options: AlphaBetaStrategyOptions = {}) {
    this._settings = options.difficulty === CUSTOM_DIFFICULTY
      ? customAlphaBetaSettings(options.custom)
      : ALPHA_BETA_CONFIG[options.difficulty ?? AIDifficulty.HARD];
    this._rng = options.seed !== undefined ? mulberry32(options.seed) : Math.random;
  }

  async calculateMove(
    board: BoardSnapshot,
    context: MoveContext,
    request?: { readonly signal: AbortSignal },
  ): Promise<number> {
    if (board.length !== 9 || (context.variant !== undefined && context.variant.id !== VARIANT.CLASSIC_3X3)) {
      throw new RangeError(
        `RustAlphaBetaStrategy does not support this board: ${context.variant?.id ?? "unknown variant"} with ${board.length} cells.`,
      );
    }
    const legal = MOVE_ORDER_3X3.filter((index) => typeof board[index] !== "string");
    if (legal.length === 0) {
      throw new MoveStrategyError("no_legal_moves", "RustAlphaBetaStrategy: no legal moves available (board is full).");
    }

    const engine = await loadEngine();
    // A request cancelled while the module loaded must not advance the random
    // sequence that the next request continues.
    if (request?.signal.aborted === true) throw new Error("AI request aborted.");

    const { maxDepth, mistakeRate, deterministicTieBreak } = this._settings;
    if (this._rng() < mistakeRate) return pickRandom(legal, this._rng);
    const best = engine.classicBestMoves(encodeBoard(board, context.aiSymbol), maxDepth);
    const [first] = best;
    if (first === undefined) throw new Error("The Rust engine returned no move.");
    return best.length === 1 || deterministicTieBreak ? first : pickRandom([...best], this._rng);
  }
}

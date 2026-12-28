import type { MCTSCustomSettings } from "./config";
import type { MoveContext, MoveStrategy } from "@/ai/types";
import type { BoardSnapshot } from "@/game/types/Board.types";

import { AIDifficulty, CUSTOM_DIFFICULTY } from "@/ai/difficulty";
import { UltimatePosition } from "@/ai/engines/ultimatePosition";
import { mulberry32 } from "@/ai/rng";
import { MoveStrategyError } from "@/ai/types";
import { isVariantId, VARIANT } from "@/game/constants";

import { customMCTSSettings, MCTS_CONFIG } from "./config";
import { createLineGame } from "./lineGame";
import { chooseMCTSMove } from "./mctsSearch";
import { createUltimateGame } from "./ultimateGame";

/** A preset level (normal when omitted) or normalized custom parameters, with an optional seed. */
export type MCTSStrategyOptions =
  | { readonly difficulty?: AIDifficulty; readonly seed?: number }
  | { readonly difficulty: typeof CUSTOM_DIFFICULTY; readonly custom: MCTSCustomSettings; readonly seed?: number };

/**
 * {@link MoveStrategy} backed by Monte Carlo tree search on every variant:
 * plain MCTS on easy and normal, hybrid MCTS on hard, expert and custom.
 * The RNG is created once per instance, so a seed reproduces the sequence of
 * moves across calculations and restarts, like the other built-in engines.
 */
export class MCTSStrategy implements MoveStrategy {
  private readonly _options: MCTSStrategyOptions;
  private readonly _rng: () => number;

  constructor(options: MCTSStrategyOptions = {}) {
    this._options = options;
    this._rng = options.seed !== undefined ? mulberry32(options.seed) : Math.random;
  }

  async calculateMove(
    board: BoardSnapshot,
    context: MoveContext,
    request?: { readonly signal: AbortSignal },
  ): Promise<number> {
    const variant = context.variant;
    if (variant === undefined || !isVariantId(variant.id) || board.length !== variant.rows * variant.columns) {
      throw new RangeError(`MCTSStrategy does not support this board: ${variant?.id ?? "unknown variant"} with ${board.length} cells.`);
    }
    if (!board.some((field) => typeof field !== "string")) {
      throw new MoveStrategyError("no_legal_moves", "MCTSStrategy: no legal moves available (board is full).");
    }
    const options = this._options;
    const settings = options.difficulty === CUSTOM_DIFFICULTY
      ? customMCTSSettings(variant.id, options.custom)
      : MCTS_CONFIG[variant.id][options.difficulty ?? AIDifficulty.NORMAL];
    const game = variant.id === VARIANT.ULTIMATE_9X9
      ? createUltimateGame(new UltimatePosition(board, context.aiSymbol, context.lastMove), settings, this._rng)
      : createLineGame(board, variant, context.aiSymbol, settings, this._rng);
    return chooseMCTSMove(game, settings, request?.signal);
  }
}

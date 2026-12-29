import type { AlphaBetaCustomSettings, AlphaBetaSettings, HeuristicVariantId } from "./config";
import type { MoveContext, MoveStrategy } from "@/ai/types";
import type { VariantDescriptor } from "@/game/contracts";
import type { BoardField, BoardSnapshot } from "@/game/types/Board.types";
import type { PlayerSymbol } from "@/game/types/Symbol.types";

import { AIDifficulty, CUSTOM_DIFFICULTY } from "@/ai/difficulty";
import { UltimatePosition } from "@/ai/engines/ultimatePosition";
import { createVanishingPosition } from "@/ai/engines/vanishingPosition";
import { mulberry32, pickRandom } from "@/ai/rng";
import { MoveStrategyError } from "@/ai/types";
import { VARIANT } from "@/game/constants";

import { alphaBeta } from "./alphaBeta";
import {
  ALPHA_BETA_CONFIG, customAlphaBetaSettings, customHeuristicSettings, customVanishingSettings, HEURISTIC_CONFIG,
  isHeuristicVariant, isVanishingVariant, ULTIMATE_CONFIG, VANISHING_CONFIG, type VanishingVariantId,
} from "./config";
import { chooseHeuristicMove } from "./heuristicSearch";
import { MOVE_ORDER_3X3 } from "./moveOrder";
import { chooseUltimateMove } from "./ultimateSearch";
import { chooseVanishingMove } from "./vanishingSearch";

/** A preset level (hard when omitted) or normalized custom parameters, with an optional seed. */
export type AlphaBetaStrategyOptions =
  | { readonly difficulty?: AIDifficulty; readonly seed?: number }
  | {
    readonly difficulty: typeof CUSTOM_DIFFICULTY;
    readonly custom: AlphaBetaCustomSettings;
    readonly seed?: number;
  };

/**
 * {@link MoveStrategy} backed by alpha-beta pruning with per-difficulty knobs.
 * On classic-3x3 it calls {@link alphaBeta} for each legal move and reads the
 * difficulty knobs from {@link ALPHA_BETA_CONFIG}. On the larger variants it runs
 * a depth-limited search with a line heuristic, configured by {@link HEURISTIC_CONFIG},
 * on ultimate-9x9 one that scores small boards, configured by {@link ULTIMATE_CONFIG}, and
 * on the vanishing variants one that lifts the oldest symbols, configured by {@link VANISHING_CONFIG}.
 *
 * The RNG is created once per instance (persistent), so a given `seed`
 * produces a reproducible sequence across calculations and session restarts.
 * Create a fresh strategy instance to replay its sequence from the beginning.
 */
export class AlphaBetaStrategy implements MoveStrategy {
  private readonly _options: AlphaBetaStrategyOptions;
  private readonly _settings: AlphaBetaSettings;
  private readonly _rng: () => number;

  constructor(options: AlphaBetaStrategyOptions = {}) {
    this._options = options;
    this._settings = options.difficulty === CUSTOM_DIFFICULTY
      ? customAlphaBetaSettings(options.custom)
      : ALPHA_BETA_CONFIG[options.difficulty ?? AIDifficulty.HARD];
    this._rng =
      options.seed !== undefined ? mulberry32(options.seed) : Math.random;
  }

  async calculateMove(
    board: BoardSnapshot,
    context: MoveContext,
  ): Promise<number> {
    const variant = context.variant;
    if (variant !== undefined && isHeuristicVariant(variant.id) &&
        board.length === variant.rows * variant.columns) {
      return this._calculateHeuristic(board, variant, variant.id, context.aiSymbol);
    }
    if (variant?.id === VARIANT.ULTIMATE_9X9 && board.length === variant.rows * variant.columns) {
      return this._calculateUltimate(board, context);
    }
    if (variant !== undefined && isVanishingVariant(variant.id) && board.length === variant.rows * variant.columns) {
      return this._calculateVanishing(board, variant, variant.id, context);
    }
    if (board.length !== 9 || (variant !== undefined && variant.id !== VARIANT.CLASSIC_3X3)) {
      throw new RangeError(
        `AlphaBetaStrategy does not support this board: ${variant?.id ?? "unknown variant"} with ${board.length} cells.`,
      );
    }
    return this._calculateClassic(board, context);
  }

  /** Depth-limited search with a line heuristic on the larger boards. */
  private _calculateHeuristic(
    board: BoardSnapshot,
    variant: VariantDescriptor,
    id: HeuristicVariantId,
    aiSymbol: PlayerSymbol,
  ): number {
    if (!board.some((field) => typeof field !== "string")) {
      throw new MoveStrategyError("no_legal_moves", "AlphaBetaStrategy: no legal moves available (board is full).");
    }
    const options = this._options;
    const settings = options.difficulty === CUSTOM_DIFFICULTY
      ? customHeuristicSettings(options.custom)
      : HEURISTIC_CONFIG[id][options.difficulty ?? AIDifficulty.HARD];
    return chooseHeuristicMove(board, variant, aiSymbol, settings, this._rng);
  }

  /** Depth-limited search of the small boards on ultimate-9x9. */
  private _calculateUltimate(board: BoardSnapshot, context: MoveContext): number {
    const position = new UltimatePosition(board, context.aiSymbol, context.lastMove);
    if (position.legalMoves().length === 0) {
      throw new MoveStrategyError("no_legal_moves", "AlphaBetaStrategy: no legal moves available (every small board is closed).");
    }
    const options = this._options;
    const settings = options.difficulty === CUSTOM_DIFFICULTY
      ? customAlphaBetaSettings(options.custom)
      : ULTIMATE_CONFIG[options.difficulty ?? AIDifficulty.HARD];
    return chooseUltimateMove(position, settings, this._rng);
  }

  /** Depth-limited search where symbols vanish, so a running game always has a legal move. */
  private _calculateVanishing(
    board: BoardSnapshot, variant: VariantDescriptor, id: VanishingVariantId, context: MoveContext,
  ): number {
    const options = this._options;
    const settings = options.difficulty === CUSTOM_DIFFICULTY
      ? customVanishingSettings(id, options.custom)
      : VANISHING_CONFIG[id][options.difficulty ?? AIDifficulty.HARD];
    return chooseVanishingMove(createVanishingPosition(board, variant, context), settings, this._rng);
  }

  /** Full or depth-limited alpha-beta on classic 3x3. */
  private _calculateClassic(board: BoardSnapshot, context: MoveContext): number {
    const legalIndices = MOVE_ORDER_3X3.filter(
      (i) => typeof board[i] !== "string",
    );
    if (legalIndices.length === 0) {
      throw new MoveStrategyError(
        "no_legal_moves",
        "AlphaBetaStrategy: no legal moves available (board is full).",
      );
    }

    const config = this._settings;

    // Mistake: with probability `mistakeRate`, ignore the search and play a
    // random legal move.
    if (this._rng() < config.mistakeRate) return pickRandom(legalIndices, this._rng);

    const { aiSymbol, opponentSymbol } = context;
    const fields = [...board] as BoardField[];
    let bestScore = -Infinity;
    let best = -1;
    let ties: number[] = [];

    for (const index of legalIndices) {
      const original = fields[index] as BoardField;
      fields[index] = aiSymbol;
      const score = alphaBeta({
        fields,
        depth: 1,
        alpha: -Infinity,
        beta: Infinity,
        isMaximizing: false,
        aiSymbol,
        opponentSymbol,
        maxDepth: config.maxDepth,
      });
      fields[index] = original;

      if (score > bestScore) {
        bestScore = score;
        best = index;
        ties = [index];
      } else if (score === bestScore) {
        ties.push(index);
      }
    }

    // Tie-break: deterministic = first by move order; otherwise random among ties.
    return ties.length === 1 || config.deterministicTieBreak ? best : pickRandom(ties, this._rng);
  }
}

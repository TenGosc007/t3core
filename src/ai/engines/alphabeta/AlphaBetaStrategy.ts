import type { AlphaBetaCustomSettings, AlphaBetaSettings } from "./config";
import type { MoveContext, MoveStrategy } from "@/ai/types";
import type { BoardField, BoardSnapshot } from "@/game/types/Board.types";

import { AIDifficulty, CUSTOM_DIFFICULTY } from "@/ai/difficulty";
import { mulberry32 } from "@/ai/rng";
import { MoveStrategyError } from "@/ai/types";

import { alphaBeta, MOVE_ORDER_3X3 } from "./alphaBeta";
import { ALPHA_BETA_CONFIG, customAlphaBetaSettings } from "./config";

/** A preset level (hard when omitted) or normalized custom parameters, with an optional seed. */
export type AlphaBetaStrategyOptions =
  | { readonly difficulty?: AIDifficulty; readonly seed?: number }
  | {
    readonly difficulty: typeof CUSTOM_DIFFICULTY;
    readonly custom: AlphaBetaCustomSettings;
    readonly seed?: number;
  };

/**
 * {@link MoveStrategy} backed by Alfa-Beta pruning with per-difficulty knobs.
 *
 * Does **not** delegate to {@link getBestMove} — `getBestMove` takes a
 * {@link GameView} (read-only view of game state), while this strategy
 * receives only a `BoardSnapshot` + {@link MoveContext}. Instead it calls {@link alphaBeta} directly and
 * shares {@link ALPHA_BETA_CONFIG} with `getBestMove` as the single source of
 * truth for difficulty knobs.
 *
 * The RNG is created once per instance (persistent), so a given `seed`
 * produces a reproducible sequence across calculations and session restarts.
 * The stateless `getBestMove` helper rebuilds its RNG on every call; the same
 * seed and position reproduce the same move. Create a fresh strategy instance
 * to replay its sequence from the beginning.
 */
export class AlphaBetaStrategy implements MoveStrategy {
  private readonly _settings: AlphaBetaSettings;
  private readonly _rng: () => number;

  constructor(options: AlphaBetaStrategyOptions = {}) {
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
    if (board.length !== 9) {
      throw new RangeError(
        `AlphaBetaStrategy supports only the 3x3 variant (9-cell board), got: ${board.length} cells.`,
      );
    }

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

    // Mistake: with probability `mistakeRate`, ignore Alfa-Beta and play a
    // random legal move.
    if (this._rng() < config.mistakeRate) {
      const index = legalIndices[
        Math.floor(this._rng() * legalIndices.length)
      ] as number;
      return index;
    }

    const { aiSymbol, opponentSymbol } = context;
    const fields = [...board] as BoardField[];
    let bestScore = -Infinity;
    let bestIndices: number[] = [];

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
        bestIndices = [index];
      } else if (score === bestScore) {
        bestIndices.push(index);
      }
    }

    // Tie-break: deterministic = first by move order; otherwise random among ties.
    const index =
      bestIndices.length === 1 || config.deterministicTieBreak
        ? (bestIndices[0] as number)
        : (bestIndices[Math.floor(this._rng() * bestIndices.length)] as number);
    return index;
  }
}

import type { RustEngine } from "./loadEngine";
import type { AlphaBetaStrategyOptions } from "@/ai/engines/alphabeta/AlphaBetaStrategy";
import type { MoveContext, MoveStrategy } from "@/ai/types";
import type { VariantDescriptor } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { PlayerSymbol } from "@/game/types/Symbol.types";

import { AIDifficulty, CUSTOM_DIFFICULTY } from "@/ai/difficulty";
import {
  ALPHA_BETA_CONFIG, customAlphaBetaSettings, customHeuristicSettings, HEURISTIC_CONFIG, type HeuristicVariantId,
  isHeuristicVariant, ULTIMATE_CONFIG,
} from "@/ai/engines/alphabeta/config";
import { MOVE_ORDER_3X3 } from "@/ai/engines/alphabeta/moveOrder";
import { mulberry32, pickRandom } from "@/ai/rng";
import { MoveStrategyError } from "@/ai/types";
import { VARIANT } from "@/game/constants";

import { loadEngine } from "./loadEngine";

/** The board as the Rust engine reads it: 0 empty, 1 the AI, 2 its opponent. */
function encodeBoard(board: BoardSnapshot, aiSymbol: PlayerSymbol): Uint8Array {
  return Uint8Array.from(board, (field) => typeof field !== "string" ? 0 : field === aiSymbol ? 1 : 2);
}

/** What a level needs besides the search itself, which differs between the boards. */
type Level = { readonly mistakeRate: number; readonly deterministicTieBreak: boolean };

/**
 * Alpha-beta whose search runs in Rust. Levels, mistakes and tie-breaks stay in
 * TypeScript and use the random generator in the same order as
 * `AlphaBetaStrategy`, so both play the same moves from the same seed.
 */
export class RustAlphaBetaStrategy implements MoveStrategy {
  private readonly _options: AlphaBetaStrategyOptions;
  private readonly _rng: () => number;

  constructor(options: AlphaBetaStrategyOptions = {}) {
    this._options = options;
    this._rng = options.seed !== undefined ? mulberry32(options.seed) : Math.random;
  }

  async calculateMove(
    board: BoardSnapshot,
    { aiSymbol, variant, lastMove }: MoveContext,
    request?: { readonly signal: AbortSignal },
  ): Promise<number> {
    const large = variant !== undefined && isHeuristicVariant(variant.id) &&
      board.length === variant.rows * variant.columns ? { variant, id: variant.id } : null;
    const ultimate = variant?.id === VARIANT.ULTIMATE_9X9 && board.length === variant.rows * variant.columns;
    if (large === null && !ultimate && (board.length !== 9 || (variant !== undefined && variant.id !== VARIANT.CLASSIC_3X3))) {
      throw new RangeError(
        `RustAlphaBetaStrategy does not support this board: ${variant?.id ?? "unknown variant"} with ${board.length} cells.`,
      );
    }
    if (board.every((field) => typeof field === "string")) {
      throw new MoveStrategyError("no_legal_moves", "RustAlphaBetaStrategy: no legal moves available (board is full).");
    }

    const engine = await loadEngine();
    // A request cancelled while the module loaded must not advance the random
    // sequence that the next request continues.
    if (request?.signal.aborted === true) throw new Error("AI request aborted.");

    const cells = encodeBoard(board, aiSymbol);
    if (ultimate) return this._chooseUltimate(engine, cells, lastMove?.position);
    return large === null
      ? this._chooseClassic(engine, cells)
      : this._chooseLarge(engine, cells, large.variant, large.id);
  }

  private _chooseClassic(engine: RustEngine, cells: Uint8Array): number {
    const options = this._options;
    const settings = options.difficulty === CUSTOM_DIFFICULTY
      ? customAlphaBetaSettings(options.custom)
      : ALPHA_BETA_CONFIG[options.difficulty ?? AIDifficulty.HARD];
    return this._choose(
      settings,
      () => MOVE_ORDER_3X3.filter((index) => cells[index] === 0),
      () => engine.classicBestMoves(cells, settings.maxDepth),
    );
  }

  private _chooseLarge(
    engine: RustEngine, cells: Uint8Array, { rows, columns, winLength }: VariantDescriptor, id: HeuristicVariantId,
  ): number {
    const options = this._options;
    const settings = options.difficulty === CUSTOM_DIFFICULTY
      ? customHeuristicSettings(options.custom)
      : HEURISTIC_CONFIG[id][options.difficulty ?? AIDifficulty.HARD];
    return this._choose(
      settings,
      () => engine.lineNearbyMoves(cells, rows, columns, winLength),
      () => engine.lineBestMoves(cells, rows, columns, winLength, settings.maxDepth, settings.radius, settings.threats),
    );
  }

  private _chooseUltimate(engine: RustEngine, cells: Uint8Array, lastMove: number | undefined): number {
    const legal = engine.ultimateLegalMoves(cells, lastMove);
    if (legal.length === 0) {
      throw new MoveStrategyError(
        "no_legal_moves", "RustAlphaBetaStrategy: no legal moves available (every small board is closed).",
      );
    }
    const options = this._options;
    const settings = options.difficulty === CUSTOM_DIFFICULTY
      ? customAlphaBetaSettings(options.custom)
      : ULTIMATE_CONFIG[options.difficulty ?? AIDifficulty.HARD];
    return this._choose(settings, () => legal, () => engine.ultimateBestMoves(cells, lastMove, settings.maxDepth));
  }

  /** Plays a mistake or one of the best moves; draws from the generator only when it has to choose. */
  private _choose(level: Level, mistakes: () => Iterable<number>, search: () => Iterable<number>): number {
    if (this._rng() < level.mistakeRate) return pickRandom([...mistakes()], this._rng);
    const best = [...search()];
    const [first] = best;
    if (first === undefined) throw new Error("The Rust engine returned no move.");
    return best.length === 1 || level.deterministicTieBreak ? first : pickRandom(best, this._rng);
  }
}

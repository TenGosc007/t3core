import type { RustEngine } from "./loadEngine";
import type { AlphaBetaStrategyOptions } from "@/ai/engines/alphabeta/AlphaBetaStrategy";
import type { MoveContext, MoveStrategy } from "@/ai/types";
import type { GameMove, VariantDescriptor } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { PlayerSymbol } from "@/game/types/Symbol.types";

import { AIDifficulty, CUSTOM_DIFFICULTY } from "@/ai/difficulty";
import {
  ALPHA_BETA_CONFIG, customAlphaBetaSettings, customHeuristicSettings, customVanishingSettings, HEURISTIC_CONFIG,
  type HeuristicVariantId, isHeuristicVariant, isVanishingVariant, ULTIMATE_CONFIG, VANISHING_CONFIG,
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

/**
 * The cells of the moves whose symbols are on the board, oldest first. The Rust
 * engine rebuilds the position from them, so they must lead to `board`.
 */
function encodeMoves(board: BoardSnapshot, moves: readonly GameMove[], markLimit: number, variant: string): Uint8Array {
  const live = moves.slice(-2 * markLimit);
  const symbols = board.filter((field) => typeof field === "string").length;
  if (symbols !== live.length || live.some(({ player, position }) => board[position] !== player)) {
    throw new TypeError("The engine needs the moves that led to the board of " + variant + ".");
  }
  return Uint8Array.from(live, ({ position }) => position);
}

/** What a level needs besides the search itself, which differs between the boards. */
type Level = { readonly mistakeRate: number; readonly deterministicTieBreak: boolean };

/** Whether a board is the classic one; a caller may leave the variant out there. */
function isClassicBoard(board: BoardSnapshot, variant: MoveContext["variant"]): boolean {
  return board.length === 9 && (variant === undefined || variant.id === VARIANT.CLASSIC_3X3);
}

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
    context: MoveContext,
    request?: { readonly signal: AbortSignal },
  ): Promise<number> {
    const { aiSymbol, variant, lastMove } = context;
    const fits = variant !== undefined && board.length === variant.rows * variant.columns;
    if (fits && isVanishingVariant(variant.id)) {
      return this._chooseVanishing(await this._load(request), board, variant, context.moves ?? []);
    }
    const large = fits && isHeuristicVariant(variant.id) ? { variant, id: variant.id } : null;
    const ultimate = fits && variant.id === VARIANT.ULTIMATE_9X9;
    if (large === null && !ultimate && !isClassicBoard(board, variant)) {
      throw new RangeError(
        `RustAlphaBetaStrategy does not support this board: ${variant?.id ?? "unknown variant"} with ${board.length} cells.`,
      );
    }
    if (board.every((field) => typeof field === "string")) {
      throw new MoveStrategyError("no_legal_moves", "RustAlphaBetaStrategy: no legal moves available (board is full).");
    }

    const engine = await this._load(request);
    const cells = encodeBoard(board, aiSymbol);
    if (ultimate) return this._chooseUltimate(engine, cells, lastMove?.position);
    return large === null
      ? this._chooseClassic(engine, cells)
      : this._chooseLarge(engine, cells, large.variant, large.id);
  }

  /**
   * The engine, once it has loaded. A request cancelled meanwhile must not
   * advance the random sequence that the next request continues.
   */
  private async _load(request: { readonly signal: AbortSignal } | undefined): Promise<RustEngine> {
    const engine = await loadEngine();
    if (request?.signal.aborted === true) throw new Error("AI request aborted.");
    return engine;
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

  private _chooseVanishing(
    engine: RustEngine, board: BoardSnapshot, { id, rows, winLength, markLimit }: VariantDescriptor,
    moves: readonly GameMove[],
  ): number {
    if (!isVanishingVariant(id) || markLimit === null) throw new RangeError("No symbol vanishes on " + id + ".");
    const cells = encodeMoves(board, moves, markLimit, id);
    const options = this._options;
    const settings = options.difficulty === CUSTOM_DIFFICULTY
      ? customVanishingSettings(id, options.custom)
      : VANISHING_CONFIG[id][options.difficulty ?? AIDifficulty.HARD];
    return this._choose(
      settings,
      () => engine.vanishingNearbyMoves(cells, rows, winLength, markLimit, settings.radius),
      () => engine.vanishingBestMoves(
        cells, rows, winLength, markLimit, settings.maxDepth, settings.radius, settings.threats,
      ),
    );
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

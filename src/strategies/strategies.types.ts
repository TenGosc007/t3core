import type { GameMove, UltimateState, VanishingState, VariantDescriptor } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { GameStatus } from "@/game/types/Game.types";
import type { PlayerSymbol } from "@/game/types/Symbol.types";

/** Read-only operations for both live positions and private AI simulations. */
export type GameRules = {
  /**
   * Checks a simulated move against variant rules without mutating the board.
   * @param fields - Position to inspect, using the selected variant's dimensions.
   * @param index - Zero-based row-major candidate cell.
   * @param player - Symbol to place; session turn ownership is validated separately.
   * @param lastMove - The move that produced the position, such as `AIInput.lastMove`
   *   or the previous simulated move. ultimate-9x9 needs it once the board holds a
   *   symbol; the other variants ignore it.
   * @returns Whether the move is legal for these rules.
   * @throws {TypeError} When a variant needs lastMove and it is missing.
   */
  readonly isLegalMove: (fields: BoardSnapshot, index: number, player: PlayerSymbol, lastMove?: GameMove | null) => boolean;
  /**
   * Lists legal moves without applying them.
   * @param fields - Position to inspect, using the selected variant's dimensions.
   * @param player - Symbol for which moves are requested.
   * @param lastMove - The move that produced the position, as in isLegalMove().
   * @returns Read-only zero-based cell indices; empty for a terminal position.
   *   The board alone does not show a draw by repetition on the vanishing
   *   variants; pass the moves to getStatus() to detect it.
   * @throws {TypeError} When a variant needs lastMove and it is missing.
   */
  readonly getLegalMoves: (fields: BoardSnapshot, player: PlayerSymbol, lastMove?: GameMove | null) => readonly number[];
  /**
   * Evaluates a live or simulated position without changing it.
   * @param fields - Position using the selected variant's dimensions.
   * @param moves - Every move that produced the position, oldest first, such as
   *   `AIInput.moves` with the simulated moves added. The vanishing variants need
   *   it to report a draw by repetition; without it they report only a win.
   *   The other variants ignore it.
   * @returns Read-only running, win or draw result.
   */
  readonly getStatus: (fields: BoardSnapshot, moves?: readonly GameMove[]) => Readonly<GameStatus>;
};

/** Why the rules of a variant refuse an empty cell in a running game. */
export type CellRefusal = "wrong_small_board" | "small_board_closed";

/** Internal rule strategy; board construction remains owned by Game. */
export type GameStrategy = GameRules & {
  readonly descriptor: VariantDescriptor;
  readonly boardSize: number;
  /**
   * Why the next move may not go to a cell, apart from occupancy and the game
   * status, or null when it may. Absent when every empty cell is allowed.
   */
  readonly getCellRefusal?: (fields: BoardSnapshot, index: number, lastMove: GameMove | null) => CellRefusal | null;
  /** Frozen small-board state; absent for variants with a single board. */
  readonly getUltimateState?: (fields: BoardSnapshot, lastMove: GameMove | null) => UltimateState;
  /** Frozen cells of the symbols that vanish next; absent for variants without a symbol limit. */
  readonly getVanishing?: (moves: readonly GameMove[]) => VanishingState;
};

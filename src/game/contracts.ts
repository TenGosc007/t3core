/** Fixed player symbols; O always starts a new game. */
export type PlayerSymbol = "O" | "X";

/** One-based label (index + 1) for an empty cell, or O/X for an occupied one. Move indices are zero-based. */
export type BoardField = number | PlayerSymbol;
/** Read-only row-major board array; snapshots supplied by the game are frozen. */
export type BoardSnapshot = readonly BoardField[];

/** One applied move: the symbol placed and its zero-based row-major cell index. */
export type GameMove = { readonly player: PlayerSymbol; readonly position: number };

/**
 * Implemented variant identifier: classic-3x3 (three in a row on 3×3),
 * four-in-row-5x5 (four in a row on 5×5), five-in-row-7x7 (five in a row on 7×7)
 * or gomoku-15x15 (five in a row on 15×15).
 */
export type VariantId = "classic-3x3" | "four-in-row-5x5" | "five-in-row-7x7" | "gomoku-15x15";

/** Resolved metadata, not a configuration object accepted by the constructor. */
export type VariantDescriptor = {
  /** Complete variant identifier. */
  readonly id: string;
  /** Number of board rows. */
  readonly rows: number;
  /** Number of board columns. */
  readonly columns: number;
  /** Required number of consecutive matching symbols in a winning line. */
  readonly winLength: number;
  /** Whether longer lines also win (at-least) or only exact-length lines count (exact). */
  readonly lineRule: "at-least" | "exact";
  /**
   * When a position without a winner is a draw: full-board only once every cell
   * is occupied; no-winnable-line as soon as neither player can complete a line,
   * counting each player's remaining moves, so play ends without filling dead cells.
   */
  readonly drawRule: "full-board" | "no-winnable-line";
};

/** Position without a winner or draw; session phase determines whether play is enabled. */
export type RunningGameStatus = { readonly status: "running" };

/** Terminal position: a win with its winning symbol and lines, or a draw. */
export type FinishedGameStatus =
  | {
    readonly status: "win";
    readonly winner: PlayerSymbol;
    /**
     * Every completed line of the winner, each as zero-based row-major cell
     * indices. One move can complete two lines at once; highlight `lines.flat()`.
     */
    readonly lines: readonly (readonly number[])[];
  }
  | { readonly status: "draw" };

/** Position result, separate from the session lifecycle phase. */
export type GameStatus = RunningGameStatus | FinishedGameStatus;

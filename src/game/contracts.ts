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
 * four-in-row-5x5 (four in a row on 5×5), five-in-row-7x7 (five in a row on 7×7),
 * gomoku-15x15 (five in a row on 15×15), ultimate-9x9 (nine small 3×3 boards,
 * three won boards in a line), or vanishing-3x3, vanishing-5x5 and vanishing-7x7
 * (three, four and five in a row, where a player keeps at most three, five and
 * eight symbols on the board).
 */
export type VariantId =
  | "classic-3x3" | "four-in-row-5x5" | "five-in-row-7x7" | "gomoku-15x15" | "ultimate-9x9"
  | "vanishing-3x3" | "vanishing-5x5" | "vanishing-7x7";

/** Resolved metadata, not a configuration object accepted by the constructor. */
export type VariantDescriptor = {
  /** Complete variant identifier. */
  readonly id: string;
  /** Number of board rows. */
  readonly rows: number;
  /** Number of board columns. */
  readonly columns: number;
  /**
   * Required number of consecutive matching symbols in a winning line. With
   * smallBoards, both the symbols that win a small board and the won small
   * boards that win the game.
   */
  readonly winLength: number;
  /** Whether longer lines also win (at-least) or only exact-length lines count (exact). */
  readonly lineRule: "at-least" | "exact";
  /**
   * When a position without a winner is a draw:
   * - full-board: only once every cell is occupied.
   * - no-winnable-line: as soon as neither player can complete a line, counting
   *   each player's remaining moves, so play ends without filling dead cells.
   *   With smallBoards, the line is one of small boards: play ends once every
   *   such line holds a board that each player can no longer win.
   * - repetition: when the same position occurs for the third time, with the same
   *   symbols, placed in the same order, and the same player to move.
   */
  readonly drawRule: "full-board" | "no-winnable-line" | "repetition";
  /**
   * Size of the small boards that make up the board, or null for a single
   * board. When set, a win takes small boards in a line instead of cells, and
   * the last move decides where the next one goes; see SessionSnapshot.ultimate.
   */
  readonly smallBoards: { readonly rows: number; readonly columns: number } | null;
  /**
   * How many symbols a player keeps on the board, or null without a limit. A
   * player who has that many removes the oldest one with the next move; see
   * SessionSnapshot.vanishing.
   */
  readonly markLimit: number | null;
};

/** Result of a small board: its winner, a draw once it is full, or null while it is open. */
export type SmallBoardResult = PlayerSymbol | "draw" | null;

/** Small boards of an ultimate-9x9 position, numbered from 0 to 8 in row-major order. */
export type UltimateState = {
  /**
   * The small board the next move must be played in. Null when every open
   * board is allowed (at the start, or after a move that points to a closed
   * one) and once the game is won or drawn.
   */
  readonly activeBoard: number | null;
  /** Result of each of the nine small boards. */
  readonly boards: readonly SmallBoardResult[];
};

/**
 * The symbols that vanish next on a board with a markLimit, for each player.
 * The next move of a player places a symbol and removes the one on this
 * zero-based cell. Until then the symbol still occupies its cell, so no player
 * can place another one there. Null while the player is below the limit, and
 * for both players once the game is won or drawn.
 */
export type VanishingState = { readonly O: number | null; readonly X: number | null };

/** Position without a winner or draw; session phase determines whether play is enabled. */
export type RunningGameStatus = { readonly status: "running" };

/**
 * Why a player lost without a completed line: they gave up (resignation), ran out
 * of time (timeout) or left the game (abandonment). The application decides
 * when a timeout or abandonment happened and reports it with forfeit().
 */
export type ForfeitReason = "resignation" | "timeout" | "abandonment";

/** What decided a win: a completed line, or the reason the opponent forfeited. */
export type WinReason = "line" | ForfeitReason;

/** What decided a draw: the variant's drawRule for the position, or an agreement of the players. */
export type DrawReason = "position" | "agreement";

/** Finished game: a win with its winning symbol, reason and lines, or a draw. */
export type FinishedGameStatus =
  | {
    readonly status: "win";
    readonly winner: PlayerSymbol;
    /** A completed line, or why the opponent forfeited. */
    readonly reason: WinReason;
    /**
     * Every completed line of the winner, each as zero-based row-major cell
     * indices; empty when the opponent forfeited. One move can complete two lines at once; highlight `lines.flat()`.
     * With small boards, these are the lines that won the small boards of the
     * winning line, so three or more lines of three cells.
     */
    readonly lines: readonly (readonly number[])[];
  }
  | {
    readonly status: "draw";
    /** The position, by the variant's drawRule, or an agreement of the players. */
    readonly reason: DrawReason;
  };

/** Position result, separate from the session lifecycle phase. */
export type GameStatus = RunningGameStatus | FinishedGameStatus;

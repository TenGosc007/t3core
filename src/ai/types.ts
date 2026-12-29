import type { GameMove, VariantDescriptor } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { GameStatus } from "@/game/types/Game.types";
import type { PlayerSymbol } from "@/game/types/Symbol.types";
import type { GameRules } from "@/strategies/strategies.types";

/** Context passed to a {@link MoveStrategy} alongside the board snapshot. */
export type MoveContext = {
  /** Symbol of the player whose move the strategy must choose. */
  aiSymbol: PlayerSymbol;
  /** Symbol of the opponent. */
  opponentSymbol: PlayerSymbol;
  /** Current game status from `Game.gameStatus`. */
  gameStatus: GameStatus;
  /** Resolved variant; provider inputs always carry it. Without it a nine-cell board is classic-3x3. */
  variant?: VariantDescriptor;
  /** The move that produced the position; ultimate-9x9 needs it to know where the next one may go. */
  lastMove?: GameMove | null;
  /** Every move that produced the position, oldest first; the vanishing variants need it to know which symbols vanish next. */
  moves?: readonly GameMove[];
  /** Rules of the variant; provider inputs always carry them. Without them every empty cell is legal. */
  rules?: GameRules;
};

/**
 * Strategy for choosing an AI move. Receives a board snapshot and a context,
 * returns a 0-based move index. Does **not** mutate `Game` — that is the
 * session's role.
 *
 * The API is asynchronous (`Promise`) on purpose. Alpha-beta and random
 * calculate in one synchronous step; MCTS yields to the event loop between
 * slices of work. The contract also allows Worker Threads / Web Workers / WASM
 * engines without changing the session API.
 *
 * Contract:
 * - If there are legal moves → returns an index of a legal field.
 * - If there are no legal moves (a full board, or only closed small boards) → throws
 *   {@link MoveStrategyError} with code `no_legal_moves`.
 * - The returned index MUST be legal: an empty field within the board that the rules allow.
 *   Sessions validate results defensively and return an illegal_ai_move
 *   error action without applying an invalid move. Direct strategy failures
 *   still reject; session actions convert them into serializable error data.
 * - The strategy MUST NOT mutate `board` (the snapshot is readonly).
 */
export interface MoveStrategy {
  calculateMove(
    board: BoardSnapshot,
    context: MoveContext,
    request?: { readonly signal: AbortSignal },
  ): Promise<number>;
  /** Ownership transfers to the direct session; release resources on disposal. */
  dispose?(): void;
}

/**
 * Error thrown by a strategy (or by the session when validating a strategy's
 * result). `code` distinguishes the two failure modes:
 * - `no_legal_moves` — no move is possible: the board is full or every small board is closed.
 * - `illegal_move` — the strategy returned an index that is occupied, out
 *   of range or against the rules of the variant; the session refuses to apply it.
 */
export class MoveStrategyError extends Error {
  constructor(
    public readonly code: "no_legal_moves" | "illegal_move",
    message: string,
  ) {
    super(message);
    this.name = "MoveStrategyError";
  }
}

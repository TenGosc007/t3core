import type { AIStrategy } from "./types";
import type { MoveContext, MoveStrategy } from "@/ai/types";
import type { GameMove, VariantDescriptor } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { GameRules } from "@/strategies/strategies.types";

const NO_MOVES: readonly GameMove[] = Object.freeze([]);

/** Adapts a provider to the internal board/context move-selection interface. */
export class ProviderMoveStrategy implements MoveStrategy {
  private _disposed = false;

  constructor(
    private readonly _strategy: AIStrategy,
    private readonly _variant: VariantDescriptor,
    private readonly _rules: GameRules,
  ) {}

  /**
   * Always settles as a promise: a synchronous throw rejects, and a plain value
   * returned by a JavaScript provider resolves, so the session validates both.
   */
  async calculateMove(
    board: BoardSnapshot,
    context: MoveContext,
    request: { readonly signal: AbortSignal } = { signal: new AbortController().signal },
  ): Promise<number> {
    if (this._disposed) throw new Error("AI strategy is disposed.");
    const { aiSymbol, opponentSymbol } = context;
    if ((aiSymbol !== "O" && aiSymbol !== "X") ||
        (opponentSymbol !== "O" && opponentSymbol !== "X")) {
      throw new RangeError("Provider strategies require O/X symbols.");
    }
    return await this._strategy.calculateMove(Object.freeze({
      board, aiSymbol, opponentSymbol,
      gameStatus: Object.freeze({ ...context.gameStatus }),
      lastMove: context.lastMove ?? null,
      moves: context.moves ?? NO_MOVES,
      variant: this._variant,
      rules: this._rules,
    }), Object.freeze({ signal: request.signal }));
  }

  // Called structurally through MoveStrategy.dispose by disposeStrategies().
  // fallow-ignore-next-line unused-class-member
  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;
    this._strategy.dispose();
  }
}

import type { SessionOptions } from "./BaseSession";
import type { ReceiveMoveResult } from "./types";
import type { PlayerSymbol } from "@/game/contracts";
import type { Game } from "@/game/Game";

import { TwoPlayerSession } from "./TwoPlayerSession";

/**
 * One side of a game between two devices: the local player enters moves with
 * playMove(), the application passes on the opponent's with receiveMove().
 * Undo and pause are off, because one side alone cannot take back or stop a
 * game. The facade has no restart: a late first move of the previous game would
 * be legal in the new one. The transport belongs to the application.
 */
export class RemoteGame extends TwoPlayerSession {
  private readonly _localSymbol: PlayerSymbol;

  constructor(options: { game: Game; localSymbol: PlayerSymbol } & SessionOptions) {
    const { game, localSymbol, settings } = options;
    super(game, { mode: "remote", humanSymbol: null, localSymbol }, [], {
      ...options, settings: { undo: false, pause: false, timing: settings?.timing ?? false },
    });
    this._localSymbol = localSymbol;
  }

  // Called through the facade wrapper, which fallow does not resolve.
  // fallow-ignore-next-line unused-class-member
  async receiveMove(index: number, moveNumber: number): Promise<ReceiveMoveResult> {
    if (this._delivering && this._superseded(await this._afterDelivery())) return { status: "aborted" };
    return this._receiveRefusal(index, moveNumber) ?? this._applyMove(index);
  }

  /**
   * Compares the number with the history first, so a repeated message is a
   * duplicate also in the local turn and after the move that ended the game.
   */
  private _receiveRefusal(index: number, moveNumber: number): Extract<ReceiveMoveResult, { status: "rejected" }> | null {
    const unavailable = this._availability();
    if (unavailable) return { status: "rejected", reason: unavailable };
    if (this.snapshot.phase === "idle") return { status: "rejected", reason: "not_started" };
    if (!Number.isInteger(moveNumber) || moveNumber < 1) return { status: "rejected", reason: "invalid_move_number" };
    const { moves } = this._game;
    const known = moves[moveNumber - 1];
    if (known !== undefined) {
      return { status: "rejected", reason: known.position === index ? "duplicate_move" : "move_conflict" };
    }
    if (this.snapshot.phase === "finished") return { status: "rejected", reason: "game_finished" };
    if (moveNumber > moves.length + 1) return { status: "rejected", reason: "move_gap" };
    if (this._game.currentPlayer === this._localSymbol) return { status: "rejected", reason: "wrong_turn" };
    return this._moveRefusal(index);
  }
}

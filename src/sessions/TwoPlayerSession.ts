import type { ActionAborted, ActionRejected, ActionSuccess } from "./results";
import type { AgreeDrawResult, PlayMoveResult, StartResult } from "./types";

import { PlayerMoveStatus } from "@/game/types/Game.types";

import { BaseSession } from "./BaseSession";
import { parsePlayerSymbol } from "./state/createSnapshot";

type MoveOutcome =
  | ActionSuccess
  | ActionAborted
  | ActionRejected<"game_finished" | "illegal_move" | "invalid_index" | "already_selected">;

/** Play between two people, without AI; the modes differ in who enters which move. */
export abstract class TwoPlayerSession extends BaseSession {
  start(): Promise<StartResult> {
    return this._startSession();
  }

  async playMove(index: number): Promise<PlayMoveResult> {
    if (this._delivering && this._superseded(await this._afterDelivery())) return { status: "aborted" };
    return this._playRefusal(index) ?? this._applyMove(index);
  }

  /** Ends the game as a draw that the players agreed on. */
  // Called through the facade wrapper, which fallow does not resolve.
  // fallow-ignore-next-line unused-class-member
  agreeDraw(): AgreeDrawResult {
    return this._endEarly(() => this._game.agreeDraw());
  }

  /** Applies a move of the current player that the mode has accepted, then publishes it and its events. */
  protected _applyMove(index: number): MoveOutcome {
    const operation = this._beginOperation();
    try {
      const player = parsePlayerSymbol(this._game.currentPlayer);
      const status = this._game.savePlayerMove(index);
      if (!this._isCurrent(operation)) return { status: "aborted" };
      if (status !== PlayerMoveStatus.SUCCESS) {
        if (status === PlayerMoveStatus.GAME_NOT_RUNNING) {
          return { status: "rejected", reason: "game_finished" };
        }
        return { status: "rejected", reason: status };
      }
      this._clock.recordHumanMove(player);
      const finished = this._game.gameStatus.status !== "running";
      if (!this._publish(operation, finished ? "finished" : this._readyPhase, true)) {
        return { status: "aborted" };
      }
      this._emit("move", { player, position: index, removed: this._game.removedCell });
      if (!this._isCurrent(operation)) return { status: "aborted" };
      if (finished) this._emit("finished", { result: this._game.gameStatus });
      else this._emit("turn", { player: this._game.currentPlayer });
      return this._outcome(operation);
    } finally {
      this._endOperation(operation);
    }
  }
}

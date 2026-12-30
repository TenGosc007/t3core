import type { SessionOptions } from "./BaseSession";
import type { AgreeDrawResult, GameSession, PlayMoveResult, StartResult } from "./types";
import type { Game } from "@/game/Game";

import { PlayerMoveStatus } from "@/game/types/Game.types";

import { BaseSession } from "./BaseSession";
import { parsePlayerSymbol } from "./state/createSnapshot";

/** Local two-player orchestration; rules and state mutations belong to Game. */
export class PvPGame extends BaseSession implements GameSession {
  constructor(options: { game: Game } & SessionOptions) {
    super(options.game, { mode: "pvp", humanSymbol: null }, [], options);
  }

  start(): Promise<StartResult> {
    return this._startSession();
  }

  /** Ends the game as a draw that the players agreed on. */
  // Called through the facade wrapper, which fallow does not resolve.
  // fallow-ignore-next-line unused-class-member
  agreeDraw(): AgreeDrawResult {
    return this._endEarly(() => this._game.agreeDraw());
  }

  async playMove(index: number): Promise<PlayMoveResult> {
    if (this._delivering && this._superseded(await this._afterDelivery())) return { status: "aborted" };
    const refusal = this._playRefusal(index);
    if (refusal) return refusal;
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
      if (!this._publish(operation, finished ? "finished" : "human-turn", true)) {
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

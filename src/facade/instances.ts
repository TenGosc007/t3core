import type { ForfeitReason, PlayerSymbol } from "@/game/contracts";
import type { BaseSession } from "@/sessions/BaseSession";
import type { SinglePlayerGame } from "@/sessions/SinglePlayerGame";
import type { GameSessionEventPayload, GameSessionEventType, RunOptions } from "@/sessions/types";

import { AIGame } from "@/sessions/AIGame";
import { PvPGame } from "@/sessions/PvPGame";

/** Shared delegation; each concrete facade adds only its mode's actions. */
class SessionFacade<Session extends BaseSession> {
  constructor(protected readonly _session: Session) {}

  get board() { return this._session.board; }
  get currentPlayer() { return this._session.currentPlayer; }
  get gameStatus() { return this._session.gameStatus; }
  get snapshot() { return this._session.snapshot; }
  get movesCount() { return this._session.movesCount; }
  get mode() { return this._session.snapshot.mode; }

  readonly getSnapshot = () => this._session.getSnapshot();
  readonly getTurnElapsedMs = () => this._session.getTurnElapsedMs();
  readonly subscribe = (callback: () => void): (() => void) => this._session.subscribe(callback);

  on<K extends GameSessionEventType>(event: K, handler: (payload: GameSessionEventPayload<K>) => void): this {
    this._session.on(event, handler);
    return this;
  }
  off<K extends GameSessionEventType>(event: K, handler: (payload: GameSessionEventPayload<K>) => void): this {
    this._session.off(event, handler);
    return this;
  }
  restart() { return this._session.restart(); }
  stop() { return this._session.stop(); }
  undo() { return this._session.undo(); }
  undoTo(movesCount: number) { return this._session.undoTo(movesCount); }
  dispose(): void { this._session.dispose(); }
}

class HumanFacade<Session extends PvPGame | SinglePlayerGame> extends SessionFacade<Session> {
  start() { return this._session.start(); }
  playMove(index: number) { return this._session.playMove(index); }
  forfeit(player: PlayerSymbol, reason?: ForfeitReason) { return this._session.forfeit(player, reason); }
}

class PvPFacade extends HumanFacade<PvPGame> {
  agreeDraw() { return this._session.agreeDraw(); }
}

class AIFacade extends SessionFacade<AIGame> {
  step() { return this._session.step(); }
  run(options?: RunOptions) { return this._session.run(options); }
}

export function createInstance(session: PvPGame | SinglePlayerGame | AIGame) {
  if (session instanceof AIGame) return new AIFacade(session);
  return session instanceof PvPGame ? new PvPFacade(session) : new HumanFacade(session);
}

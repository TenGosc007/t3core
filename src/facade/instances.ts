import type { FacadeSession } from "./buildSession";
import type { ForfeitReason, PlayerSymbol } from "@/game/contracts";
import type { BaseSession } from "@/sessions/BaseSession";
import type { SinglePlayerGame } from "@/sessions/SinglePlayerGame";
import type { GameSessionEventPayload, GameSessionEventType, RunOptions } from "@/sessions/types";

import { AIGame } from "@/sessions/AIGame";
import { PvPGame } from "@/sessions/PvPGame";
import { RemoteGame } from "@/sessions/RemoteGame";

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
  stop() { return this._session.stop(); }
  undo() { return this._session.undo(); }
  undoTo(movesCount: number) { return this._session.undoTo(movesCount); }
  dispose(): void { this._session.dispose(); }
}

class RestartableFacade<Session extends BaseSession> extends SessionFacade<Session> {
  restart() { return this._session.restart(); }
}

class HumanFacade<Session extends PvPGame | SinglePlayerGame> extends RestartableFacade<Session> {
  start() { return this._session.start(); }
  playMove(index: number) { return this._session.playMove(index); }
  forfeit(player: PlayerSymbol, reason?: ForfeitReason) { return this._session.forfeit(player, reason); }
}

class PvPFacade extends HumanFacade<PvPGame> {
  agreeDraw() { return this._session.agreeDraw(); }
}

class RemoteFacade extends SessionFacade<RemoteGame> {
  start() { return this._session.start(); }
  playMove(index: number) { return this._session.playMove(index); }
  receiveMove(index: number, moveNumber: number) { return this._session.receiveMove(index, moveNumber); }
  forfeit(player: PlayerSymbol, reason?: ForfeitReason) { return this._session.forfeit(player, reason); }
  agreeDraw() { return this._session.agreeDraw(); }
}

class AIFacade extends RestartableFacade<AIGame> {
  step() { return this._session.step(); }
  run(options?: RunOptions) { return this._session.run(options); }
}

export function createInstance(session: FacadeSession) {
  if (session instanceof RemoteGame) return new RemoteFacade(session);
  if (session instanceof AIGame) return new AIFacade(session);
  return session instanceof PvPGame ? new PvPFacade(session) : new HumanFacade(session);
}

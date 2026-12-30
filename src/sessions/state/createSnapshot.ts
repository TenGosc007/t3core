import type { EngineError } from "../results";
import type { AIIdentity, GamePlayers, GameSettings, GameTiming, SessionIdentity, SessionSnapshot } from "./types";
import type {
  BoardSnapshot,
  GameStatus,
  PlayerSymbol,
} from "@/game/contracts";
import type { Game } from "@/game/Game";

import { isPlayerSymbol } from "@/game/constants";

import { getUndoTargets } from "./getUndoTarget";

const EMPTY: readonly [] = Object.freeze([]);
const RUNNING = Object.freeze({ status: "running" as const });

export function parsePlayerSymbol(value: string): PlayerSymbol {
  if (isPlayerSymbol(value)) return value;
  throw new RangeError(`Expected player symbol O or X, got: ${value}`);
}

function isSessionBoard(board: readonly (number | string)[]): board is BoardSnapshot {
  return board.every(
    (field) => typeof field === "number" || isPlayerSymbol(field),
  );
}

function readStatus(game: Game, previous?: SessionSnapshot): GameStatus {
  const status = game.gameStatus;
  if (status.status === "running") return RUNNING;
  if (status.status === "draw") {
    return previous?.gameStatus.status === "draw" && previous.gameStatus.reason === status.reason
      ? previous.gameStatus
      : Object.freeze({ status: "draw", reason: status.reason });
  }
  const winner = parsePlayerSymbol(status.winner);
  // Game keeps one status object per position, so phase-only changes share its lines.
  if (previous?.gameStatus.status === "win" && previous.gameStatus.winner === winner &&
      previous.gameStatus.reason === status.reason && previous.gameStatus.lines === status.lines) {
    return previous.gameStatus;
  }
  // Variant rules return frozen lines, so the snapshot can share them.
  return Object.freeze({ status: "win", winner, reason: status.reason, lines: status.lines });
}

/** What a session adds to every snapshot of its Game; fixed except for the timing. */
export type SnapshotContext = {
  readonly identity: SessionIdentity;
  /** Frozen once per session, so every snapshot shares the reference. */
  readonly settings: GameSettings;
  /** Frozen once per session, so every snapshot shares the reference. */
  readonly players: GamePlayers;
  /** The current measurement; its reference changes only with a move or reset. */
  readonly timing: () => GameTiming | null;
};

/** Build only at a session commit boundary, after Game callbacks have returned. */
export function createSnapshot(
  game: Game,
  context: SnapshotContext,
  phase: SessionSnapshot["phase"],
  error: EngineError | null,
  previous?: SessionSnapshot,
): SessionSnapshot {
  const { identity, settings, players } = context;
  const board = game.board;
  if (!isSessionBoard(board)) throw new RangeError("Sessions require O/X symbols.");
  const currentPlayer = parsePlayerSymbol(game.currentPlayer);
  const gameStatus = readStatus(game, previous);
  const moves = game.moves;
  const unchanged = previous?.board === board;
  const legalMoves = unchanged ? previous.legalMoves : game.getLegalMoves();
  // A forfeit or agreed draw ends the game on the same board, and then no symbol or small board is next.
  const samePosition = unchanged && previous.gameStatus.status === gameStatus.status;
  let undoTargets: readonly number[] = EMPTY;
  if (settings.undo) {
    undoTargets = unchanged && previous.phase !== "disposed"
      ? previous.undoTargets
      : getUndoTargets(game, identity);
  }
  const common = {
    board,
    variant: game.variant,
    ultimate: samePosition ? previous.ultimate : game.ultimate,
    vanishing: samePosition ? previous.vanishing : game.vanishing,
    currentPlayer,
    movesCount: moves.length,
    legalMoves,
    moves,
    undoTargets,
    canUndo: undoTargets.length > 0,
    settings,
    players,
    timing: context.timing(),
  };

  if (phase === "disposed") {
    return Object.freeze({ ...common, ...identity, phase, gameStatus, error: error === null ? null : Object.freeze({ ...error }), canPlay: false, canUndo: false, undoTargets: EMPTY });
  }
  if (gameStatus.status !== "running") {
    return Object.freeze({ ...common, ...identity, phase: "finished", gameStatus, error: null, canPlay: false, legalMoves: EMPTY });
  }
  const snapshot = createRunningSnapshot({ ...common, gameStatus, error: null }, identity, phase, error);
  if (snapshot === null) throw new Error(`Invalid session phase ${phase} for mode ${identity.mode}.`);
  return snapshot;
}

/** Fields shared by every running-game snapshot, before identity and phase. */
type RunningFields = Omit<
  Extract<SessionSnapshot, { readonly phase: "paused" }>,
  "mode" | "humanSymbol" | "localSymbol" | "phase" | "canPlay"
>;

function hasAI(identity: SessionIdentity): identity is AIIdentity {
  return identity.mode === "singleplayer" || identity.mode === "aivsai";
}

/** Return null for a phase that the session mode cannot report. */
function createRunningSnapshot(
  running: RunningFields,
  identity: SessionIdentity,
  phase: SessionSnapshot["phase"],
  error: EngineError | null,
): SessionSnapshot | null {
  switch (phase) {
    case "idle":
      return Object.freeze({ ...running, ...identity, phase, canPlay: false });
    case "human-turn":
      if (identity.mode === "aivsai") break;
      return Object.freeze({ ...running, ...identity, phase, canPlay: true });
    case "remote-turn":
      if (identity.mode !== "remote") break;
      return Object.freeze({ ...running, ...identity, phase, canPlay: false });
    case "ai-ready":
      if (identity.mode !== "aivsai") break;
      return Object.freeze({ ...running, ...identity, phase, canPlay: false });
    case "ai-thinking":
      if (!hasAI(identity)) break;
      return Object.freeze({ ...running, ...identity, phase, canPlay: false });
    case "paused":
      return Object.freeze({ ...running, ...identity, phase, canPlay: false });
    case "error":
      if (!hasAI(identity) || error === null) break;
      return Object.freeze({ ...running, ...identity, phase, error: Object.freeze({ ...error }), canPlay: false });
    case "finished":
    case "disposed":
      break;
  }
  return null;
}

import type { ForfeitReason, GameStatus, PlayerSymbol } from "@/index";
import type { GameSettings } from "@/sessions/state/types";

import { expect, test } from "vitest";

import { Game } from "@/game/Game";
import { FORFEIT_REASONS, replayPosition, summarizeGame, TicTacToe } from "@/index";
import { PvPGame } from "@/sessions/PvPGame";
import { SinglePlayerGame } from "@/sessions/SinglePlayerGame";

import { deferredStrategy, makeSingle, success } from "./lifecycle.helpers";

const TIMED: GameSettings = Object.freeze({ undo: false, pause: false, timing: true });

test("either PvP player can forfeit in any turn, for every reason, also before the first move", async () => {
  for (const reason of FORFEIT_REASONS) {
    for (const [player, winner] of [["O", "X"], ["X", "O"]] as const) {
      const game = new TicTacToe({ mode: "pvp" });
      const events: string[] = [];
      const phases: string[] = [];
      const results: GameStatus[] = [];
      await game.start();
      game.on("move", () => events.push("move"));
      game.on("turn", () => events.push("turn"));
      game.on("finished", ({ result }) => { events.push("finished"); results.push(result); });
      game.subscribe(() => phases.push(game.getSnapshot().phase));
      const { board, moves } = game.snapshot;

      expect(game.forfeit(player, reason)).toEqual(success);
      const status = { status: "win", winner, reason, lines: [] };
      expect(game.snapshot).toMatchObject({ phase: "finished", gameStatus: status, canPlay: false, legalMoves: [] });
      expect(results).toEqual([status]);
      expect(events).toEqual(["finished"]);
      expect(phases).toEqual(["finished"]);
      expect(game.snapshot.board).toBe(board);
      expect(game.snapshot.moves).toBe(moves);
      expect(await game.playMove(0)).toEqual({ status: "rejected", reason: "game_finished" });
      game.dispose();
      expect(game.snapshot).toMatchObject({ phase: "disposed", gameStatus: status, legalMoves: [] });
    }
  }
});

test("a forfeit is refused before the start, after a result and after disposal, without a notification", async () => {
  const game = new TicTacToe({ mode: "pvp" });
  let published = 0;
  game.subscribe(() => published++);
  expect(game.forfeit("O")).toEqual({ status: "rejected", reason: "not_started" });
  expect(published).toBe(0);
  await game.start();
  for (const move of [0, 3, 1, 4, 2]) await game.playMove(move);
  const finished = game.snapshot;
  expect(game.forfeit("O")).toEqual({ status: "rejected", reason: "game_finished" });
  expect(game.snapshot).toBe(finished);
  await game.restart();
  expect(game.forfeit("O")).toEqual(success);
  const forfeited = game.snapshot;
  expect(game.forfeit("X", "timeout")).toEqual({ status: "rejected", reason: "game_finished" });
  expect(game.snapshot).toBe(forfeited);
  game.dispose();
  expect(game.forfeit("O")).toEqual({ status: "rejected", reason: "disposed" });
});

test("invalid arguments throw and leave the game and pending work alone", async () => {
  const pending = deferredStrategy();
  const session = makeSingle(pending.strategy);
  await session.start();
  const move = session.playMove(4);
  const thinking = session.snapshot;
  const forfeit = (...args: unknown[]): unknown => Reflect.apply(session.forfeit, session, args);
  for (const args of [[], [null], [1], ["O", 5], ["O", null]]) expect(() => forfeit(...args)).toThrow(TypeError);
  for (const args of [["o"], [""], ["O", "line"], ["O", "toString"]]) expect(() => forfeit(...args)).toThrow(RangeError);
  // The AI's symbol: the human cannot take a win this way.
  expect(() => session.forfeit("X", "timeout")).toThrow("Only the human player can forfeit in singleplayer");
  expect(session.snapshot).toBe(thinking);
  pending.resolve(0);
  expect(await move).toEqual(success);
  session.dispose();
});

test("a forfeit while the AI thinks cancels it, also with pause: false, and a late answer changes nothing", async () => {
  const pending = deferredStrategy();
  const session = new SinglePlayerGame({
    game: new Game(), strategy: pending.strategy, humanSymbol: "O", aiSymbol: "X",
    settings: { undo: false, pause: false, timing: false },
  });
  await session.start();
  const move = session.playMove(4);
  expect(session.snapshot.phase).toBe("ai-thinking");
  expect(session.forfeit("O")).toEqual(success);
  expect(await move).toEqual({ status: "aborted" });
  const finished = session.snapshot;
  pending.resolve(0);
  await Promise.resolve();
  expect(session.snapshot).toBe(finished);
  expect(finished).toMatchObject({ phase: "finished", movesCount: 1, gameStatus: { winner: "X", reason: "resignation" } });
  session.dispose();
});

test("a paused game and a game with a failed AI can be forfeited", async () => {
  const paused = new TicTacToe({ mode: "pvp" });
  await paused.start();
  paused.stop();
  expect(paused.forfeit("X", "abandonment")).toEqual(success);
  expect(paused.snapshot).toMatchObject({ phase: "finished", gameStatus: { winner: "O", reason: "abandonment" } });
  // A finished game stays finished when a screen calls start() again.
  expect(await paused.start()).toEqual(success);
  expect(paused.snapshot.phase).toBe("finished");
  paused.dispose();

  const failed = makeSingle({ calculateMove: () => Promise.reject(new Error("broken")) });
  await failed.start();
  expect(await failed.playMove(4)).toMatchObject({ status: "error" });
  expect(failed.forfeit("O")).toEqual(success);
  expect(failed.snapshot).toMatchObject({ phase: "finished", error: null, gameStatus: { winner: "X" } });
  failed.dispose();
});

test("a forfeit from a move handler ends the game and supersedes the move's remaining events", async () => {
  const game = new TicTacToe({ mode: "pvp" });
  const events: string[] = [];
  await game.start();
  game.on("move", () => {
    events.push("move");
    expect(game.forfeit("X", "timeout")).toEqual(success);
  });
  game.on("turn", () => events.push("turn"));
  game.on("finished", () => events.push("finished"));
  expect(await game.playMove(4)).toEqual({ status: "aborted" });
  expect(events).toEqual(["move", "finished"]);
  expect(game.snapshot).toMatchObject({ phase: "finished", movesCount: 1, gameStatus: { winner: "O", reason: "timeout" } });
  game.dispose();
});

test("a restart from a finished handler or subscriber wins over the forfeit", async () => {
  for (const surface of ["event", "subscriber"] as const) {
    const game = new TicTacToe({ mode: "pvp" });
    await game.start();
    await game.playMove(4);
    let restarted: Promise<unknown> | null = null;
    const restart = () => {
      if (game.snapshot.phase === "finished") restarted ??= game.restart();
    };
    if (surface === "event") game.on("finished", restart);
    else game.subscribe(restart);
    expect(game.forfeit("O")).toEqual({ status: "aborted" });
    expect(await restarted).toEqual(success);
    expect(game.snapshot).toMatchObject({ phase: "human-turn", movesCount: 0, gameStatus: { status: "running" } });
    expect(game.snapshot.legalMoves).toHaveLength(9);
    game.dispose();
  }
});

test("undo removes the forfeit with the last decision; undoTo the current position keeps it", async () => {
  const game = new TicTacToe({ mode: "pvp" });
  await game.start();
  game.forfeit("O");
  expect(game.undo()).toEqual({ status: "rejected", reason: "no_history" });
  await game.restart();
  await game.playMove(4);
  await game.playMove(0);
  game.forfeit("O");
  expect(game.undoTo(2)).toEqual(success);
  expect(game.snapshot.phase).toBe("finished");
  expect(game.undo()).toEqual(success);
  expect(game.snapshot).toMatchObject({
    phase: "human-turn", movesCount: 1, currentPlayer: "X", gameStatus: { status: "running" },
  });
  expect(await game.playMove(0)).toEqual(success);
  game.dispose();
});

test("no symbol vanishes and no small board is next after a forfeit", async () => {
  const vanishing = new TicTacToe({ mode: "pvp", variant: "vanishing-3x3" });
  await vanishing.start();
  for (const move of [0, 1, 2, 3, 4, 6]) await vanishing.playMove(move);
  expect(vanishing.snapshot.vanishing).toEqual({ O: 0, X: 1 });
  vanishing.forfeit("O");
  expect(vanishing.snapshot.vanishing).toEqual({ O: null, X: null });
  const kept = vanishing.snapshot.vanishing;
  vanishing.dispose();
  expect(vanishing.snapshot.vanishing).toBe(kept);

  const ultimate = new TicTacToe({ mode: "pvp", variant: "ultimate-9x9" });
  await ultimate.start();
  await ultimate.playMove(40);
  expect(ultimate.snapshot.ultimate?.activeBoard).toBe(4);
  ultimate.forfeit("X");
  expect(ultimate.snapshot.ultimate).toEqual({ activeBoard: null, boards: Array(9).fill(null) });
  expect(Object.isFrozen(ultimate.snapshot.ultimate)).toBe(true);
  ultimate.undo();
  await ultimate.playMove(40);
  expect(ultimate.snapshot.ultimate?.activeBoard).toBe(4);
  ultimate.dispose();
});

test("timing adds the unfinished turn to the player to move, whoever forfeits", async () => {
  for (const player of ["O", "X"] as const satisfies readonly PlayerSymbol[]) {
    let time = 0;
    const session = new PvPGame({ game: new Game(), settings: TIMED, now: () => time });
    await session.start();
    time = 30;
    await session.playMove(4);
    time = 100;
    session.forfeit(player, "timeout");
    expect(session.snapshot.timing).toEqual({ gameTimeMs: 100, playerTimeMs: { O: 30, X: 70 } });
    time = 500;
    expect(session.getTurnElapsedMs()).toBe(0);
    expect(summarizeGame(session.snapshot)).toMatchObject({ gameTimeMs: 100, players: { X: { timeMs: 70 } } });
    session.dispose();
  }
});

test("timing counts an interrupted AI calculation from its request", async () => {
  let time = 0;
  const pending = deferredStrategy();
  const session = new SinglePlayerGame({
    game: new Game(), strategy: pending.strategy, humanSymbol: "O", aiSymbol: "X", settings: TIMED, now: () => time,
  });
  await session.start();
  time = 40;
  const move = session.playMove(4);
  time = 65;
  session.forfeit("O");
  const measured = { gameTimeMs: 65, playerTimeMs: { O: 40, X: 25 } };
  expect(session.snapshot.timing).toEqual(measured);
  time = 90;
  pending.resolve(0);
  await move;
  expect(session.snapshot.timing).toEqual(measured);
  session.dispose();
});

test("the summary names the reason, and a forfeit has no line and no moves to win", async () => {
  const reason: ForfeitReason = "abandonment";
  const game = new TicTacToe({ mode: "singleplayer", ai: { engine: "random", seed: 1 } });
  await game.start();
  await game.playMove(4);
  game.forfeit("O", reason);
  expect(summarizeGame(game.snapshot)).toMatchObject({
    schemaVersion: 2, result: "win", winner: "X", endReason: reason, outcome: "loss",
    winningLines: [], totalMoves: 2, movesToWin: null,
  });
  // The moves alone do not carry the result.
  expect(replayPosition(game.snapshot.variant, game.snapshot.moves).gameStatus).toEqual({ status: "running" });
  game.dispose();
});

test("PvP players can agree on a draw, with one publication and no move event", async () => {
  const game = new TicTacToe({ mode: "pvp", variant: "vanishing-3x3" });
  const events: string[] = [];
  const phases: string[] = [];
  expect(game.agreeDraw()).toEqual({ status: "rejected", reason: "not_started" });
  await game.start();
  for (const move of [0, 1, 2, 3, 4, 6]) await game.playMove(move);
  for (const event of ["move", "turn", "finished"] as const) game.on(event, () => events.push(event));
  game.subscribe(() => phases.push(game.getSnapshot().phase));
  const { board, moves } = game.snapshot;
  game.stop();
  expect(game.agreeDraw()).toEqual(success);
  const status = { status: "draw", reason: "agreement" };
  expect(game.snapshot).toMatchObject({
    phase: "finished", gameStatus: status, canPlay: false, legalMoves: [], vanishing: { O: null, X: null },
  });
  expect(game.snapshot.board).toBe(board);
  expect(game.snapshot.moves).toBe(moves);
  expect(events).toEqual(["finished"]);
  expect(phases).toEqual(["paused", "finished"]);
  expect(summarizeGame(game.snapshot)).toMatchObject({
    result: "draw", winner: null, endReason: "agreement", winningLines: [], movesToWin: null, totalMoves: 6,
  });
  expect(game.agreeDraw()).toEqual({ status: "rejected", reason: "game_finished" });
  expect(game.forfeit("O")).toEqual({ status: "rejected", reason: "game_finished" });
  expect(game.undo()).toEqual(success);
  expect(game.snapshot).toMatchObject({ phase: "human-turn", movesCount: 5, gameStatus: { status: "running" } });
  game.dispose();
  expect(game.agreeDraw()).toEqual({ status: "rejected", reason: "disposed" });
});

test("timing adds the unfinished turn before an agreed draw", async () => {
  let time = 0;
  const session = new PvPGame({ game: new Game(), settings: TIMED, now: () => time });
  await session.start();
  time = 30;
  await session.playMove(4);
  time = 100;
  session.agreeDraw();
  expect(session.snapshot.timing).toEqual({ gameTimeMs: 100, playerTimeMs: { O: 30, X: 70 } });
  session.dispose();
});

test("each mode has only its own ways to end a game early", () => {
  const single = new TicTacToe({ mode: "singleplayer" });
  const ai = new TicTacToe({ mode: "aivsai" });
  expect("forfeit" in single).toBe(true);
  expect("agreeDraw" in single).toBe(false);
  expect("forfeit" in ai || "agreeDraw" in ai).toBe(false);
  for (const game of [single, ai]) game.dispose();
});

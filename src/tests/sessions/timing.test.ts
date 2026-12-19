import type { MoveStrategy } from "@/ai/types";
import type { GameSettings } from "@/sessions/state/types";

import { afterEach, expect, test, vi } from "vitest";

import { Game } from "@/game/Game";
import { TicTacToe } from "@/index";
import { AIGame } from "@/sessions/AIGame";
import { PvPGame } from "@/sessions/PvPGame";
import { SinglePlayerGame } from "@/sessions/SinglePlayerGame";
import { SessionClock } from "@/sessions/state/SessionClock";

import { deferredStrategy } from "./lifecycle.helpers";

const TIMED: GameSettings = Object.freeze({ undo: false, pause: false, timing: true });

/** A manual monotonic clock: tests move it between session actions. */
function manualClock() {
  const clock = { time: 0, now: () => clock.time };
  return clock;
}

const timing = (gameTimeMs: number, O: number, X: number) => ({ gameTimeMs, playerTimeMs: { O, X } });

test("PvP measures the game and each human turn from the previous move", async () => {
  const clock = manualClock();
  const session = new PvPGame({ game: new Game(), settings: TIMED, now: clock.now });
  expect(session.snapshot.timing).toEqual(timing(0, 0, 0));
  clock.time = 100;
  await session.start();
  clock.time = 130;
  await session.playMove(4);
  clock.time = 150;
  await session.playMove(0);
  expect(session.snapshot.timing).toEqual(timing(50, 30, 20));
  const measured = session.snapshot.timing;
  session.dispose();
  // A phase-only change keeps the reference.
  expect(session.snapshot.timing).toBe(measured);
  expect(Object.isFrozen(measured)).toBe(true);
  expect(Object.isFrozen(measured?.playerTimeMs)).toBe(true);
});

test("singleplayer counts the human's turn and only the AI's calculation", async () => {
  const clock = manualClock();
  const pending = deferredStrategy();
  const session = new SinglePlayerGame({
    game: new Game(), strategy: pending.strategy, humanSymbol: "O", aiSymbol: "X", settings: TIMED, now: clock.now,
  });
  await session.start();
  clock.time = 40;
  const move = session.playMove(4);
  expect(session.snapshot).toMatchObject({ phase: "ai-thinking", timing: timing(40, 40, 0) });
  clock.time = 100;
  pending.resolve(0);
  await move;
  expect(session.snapshot.timing).toEqual(timing(100, 40, 60));
  session.dispose();
});

test("an AI opening is timed before the human's first turn", async () => {
  const clock = manualClock();
  const pending = deferredStrategy();
  const session = new SinglePlayerGame({
    game: new Game(), strategy: pending.strategy, humanSymbol: "X", aiSymbol: "O", settings: TIMED, now: clock.now,
  });
  const started = session.start();
  clock.time = 25;
  pending.resolve(4);
  await started;
  clock.time = 70;
  await session.playMove(0);
  expect(session.snapshot.timing).toMatchObject({ playerTimeMs: { O: 25, X: 45 } });
  session.dispose();
});

test("AI-vs-AI counts calculations for the players and waiting between steps for the game", async () => {
  const clock = manualClock();
  const calculating: MoveStrategy = {
    calculateMove: async (board) => {
      clock.time += 10;
      return board.findIndex((field) => typeof field === "number");
    },
  };
  const session = new AIGame({
    game: new Game(), strategies: [calculating, calculating], settings: TIMED, now: clock.now,
  });
  clock.time = 5;
  await session.step();
  const ready = session.snapshot;
  clock.time += 1000;
  const step = session.step();
  // ai-thinking is a phase-only change: the measurement stays the same object.
  expect(session.snapshot.phase).toBe("ai-thinking");
  expect(session.snapshot.timing).toBe(ready.timing);
  await step;
  expect(session.snapshot.timing).toEqual(timing(1020, 10, 10));
  session.dispose();
});

test("restart starts a new measurement, and a late AI answer adds nothing", async () => {
  const clock = manualClock();
  const pending = deferredStrategy();
  const session = new SinglePlayerGame({
    game: new Game(), strategy: pending.strategy, humanSymbol: "O", aiSymbol: "X", settings: TIMED, now: clock.now,
  });
  await session.start();
  clock.time = 10;
  const move = session.playMove(4);
  clock.time = 500;
  await session.restart();
  expect(session.snapshot.timing).toEqual(timing(0, 0, 0));
  pending.resolve(0);
  expect(await move).toEqual({ status: "aborted" });
  expect(session.snapshot.timing).toEqual(timing(0, 0, 0));
  // The restarted human-driven game started at the restart.
  clock.time = 520;
  const next = session.playMove(0);
  expect(session.snapshot.timing).toEqual(timing(20, 20, 0));
  session.dispose();
  await next;
});

test("without the timing option the snapshot has no timing", async () => {
  const session = new PvPGame({ game: new Game() });
  await session.start();
  await session.playMove(4);
  expect(session.snapshot.timing).toBeNull();
  session.dispose();
});

test("sessions refuse timing together with undo or pause", () => {
  for (const settings of [
    { undo: true, pause: false, timing: true },
    { undo: false, pause: true, timing: true },
  ]) {
    expect(() => new PvPGame({ game: new Game(), settings })).toThrow(RangeError);
  }
});

test("a timed game on the real clock never counts more player time than game time", async () => {
  const game = new TicTacToe({
    mode: "singleplayer", undo: false, pause: false, timing: true, ai: { engine: "random", seed: 3 },
  });
  await game.start();
  for (let snapshot = game.snapshot; snapshot.phase === "human-turn"; snapshot = game.snapshot) {
    const [move] = snapshot.legalMoves;
    if (move === undefined) break;
    await game.playMove(move);
  }
  const { timing: measured } = game.snapshot;
  expect(game.snapshot.phase).toBe("finished");
  expect(measured).not.toBeNull();
  if (measured === null) return;
  const { gameTimeMs, playerTimeMs } = measured;
  expect(playerTimeMs.O).toBeGreaterThanOrEqual(0);
  expect(playerTimeMs.X).toBeGreaterThanOrEqual(0);
  expect(playerTimeMs.O + playerTimeMs.X).toBeLessThanOrEqual(gameTimeMs + 1e-9);
  game.dispose();
});

/** A strategy whose every request waits for its own resolve(). */
function requestQueue() {
  const requests: Array<(move: number) => void> = [];
  const strategy: MoveStrategy = {
    calculateMove: () => new Promise<number>((resolve) => { requests.push(resolve); }),
  };
  return { strategy, requests };
}

afterEach(() => {
  vi.useRealTimers();
});

test("PvP turn time grows with the clock and matches what the move records", async () => {
  const clock = manualClock();
  const session = new PvPGame({ game: new Game(), settings: TIMED, now: clock.now });
  expect(session.getTurnElapsedMs()).toBe(0);
  clock.time = 100;
  await session.start();
  expect(session.getTurnElapsedMs()).toBe(0);
  clock.time = 130;
  expect(session.getTurnElapsedMs()).toBe(30);
  await session.playMove(4);
  expect(session.snapshot.timing?.playerTimeMs.O).toBe(30);
  clock.time = 175;
  const before = session.snapshot.timing?.playerTimeMs.X ?? 0;
  const elapsed = session.getTurnElapsedMs() ?? 0;
  await session.playMove(0);
  expect(session.snapshot.timing?.playerTimeMs.X).toBe(before + elapsed);
  session.dispose();
});

test("an AI turn counts from the start of its calculation, not from the last move", async () => {
  const clock = manualClock();
  const pending = deferredStrategy();
  const session = new SinglePlayerGame({
    game: new Game(), strategy: pending.strategy, humanSymbol: "O", aiSymbol: "X", settings: TIMED, now: clock.now,
  });
  await session.start();
  clock.time = 40;
  const move = session.playMove(4);
  expect(session.snapshot.phase).toBe("ai-thinking");
  expect(session.getTurnElapsedMs()).toBe(0);
  clock.time = 65;
  expect(session.getTurnElapsedMs()).toBe(25);
  pending.resolve(0);
  await move;
  expect(session.snapshot.timing?.playerTimeMs.X).toBe(25);
  expect(session.snapshot.phase).toBe("human-turn");
  expect(session.getTurnElapsedMs()).toBe(0);
  session.dispose();
});

test("a paced AI-vs-AI run reports 0 during the delay and excludes it from the AI turn", async () => {
  vi.useFakeTimers();
  const clock = manualClock();
  const { strategy, requests } = requestQueue();
  const session = new AIGame({ game: new Game(), strategies: [strategy, strategy], settings: TIMED, now: clock.now });
  const run = session.run({ moveDelayMs: 100 });
  await vi.advanceTimersByTimeAsync(0);
  clock.time = 50;
  expect(session.snapshot.phase).toBe("ai-ready");
  expect(session.getTurnElapsedMs()).toBe(0);
  clock.time = 100;
  await vi.advanceTimersByTimeAsync(100);
  expect(session.snapshot.phase).toBe("ai-thinking");
  expect(requests).toHaveLength(1);
  clock.time = 130;
  expect(session.getTurnElapsedMs()).toBe(30);
  requests[0]?.(4);
  await vi.advanceTimersByTimeAsync(0);
  expect(session.snapshot.timing?.playerTimeMs.O).toBe(30);
  session.dispose();
  expect(await run).toEqual({ status: "aborted" });
});

test("turn time restarts with the game, and finished, disposed or untimed games report 0 or null", async () => {
  const clock = manualClock();
  const session = new PvPGame({ game: new Game(), settings: TIMED, now: clock.now });
  await session.start();
  clock.time = 500;
  expect(session.getTurnElapsedMs()).toBe(500);
  await session.restart();
  expect(session.getTurnElapsedMs()).toBe(0);
  clock.time = 520;
  expect(session.getTurnElapsedMs()).toBe(20);
  for (const move of [0, 3, 1, 4, 2]) await session.playMove(move);
  expect(session.snapshot.phase).toBe("finished");
  clock.time = 900;
  expect(session.getTurnElapsedMs()).toBe(0);
  session.dispose();
  expect(session.getTurnElapsedMs()).toBe(0);

  const untimed = new PvPGame({ game: new Game() });
  await untimed.start();
  expect(untimed.getTurnElapsedMs()).toBeNull();
  untimed.dispose();
  expect(untimed.getTurnElapsedMs()).toBeNull();
});

test("restarting during an AI opening times the new request, not the stale one", async () => {
  const clock = manualClock();
  const { strategy, requests } = requestQueue();
  const session = new SinglePlayerGame({
    game: new Game(), strategy, humanSymbol: "X", aiSymbol: "O", settings: TIMED, now: clock.now,
  });
  const started = session.start();
  expect(requests).toHaveLength(1);
  clock.time = 10;
  const restarted = session.restart();
  expect(requests).toHaveLength(2);
  // The superseded start() resolves after its calculation's continuation has run.
  requests[0]?.(4);
  expect(await started).toEqual({ status: "aborted" });
  clock.time = 35;
  expect(session.snapshot.phase).toBe("ai-thinking");
  expect(session.getTurnElapsedMs()).toBe(25);
  requests[1]?.(4);
  expect(await restarted).toEqual({ status: "success", value: undefined });
  expect(session.snapshot.timing?.playerTimeMs.O).toBe(25);
  session.dispose();
});

test("the clock forgets a request only by its own signal", () => {
  const clock = manualClock();
  const sessionClock = new SessionClock(true, clock.now);
  sessionClock.startGame();
  const first = new AbortController().signal;
  const second = new AbortController().signal;
  expect(sessionClock.turnElapsed("human-turn")).toBe(0);
  sessionClock.beginAIRequest(first, 0);
  sessionClock.beginAIRequest(second, 10);
  clock.time = 30;
  sessionClock.endAIRequest(first);
  expect(sessionClock.turnElapsed("ai-thinking")).toBe(20);
  sessionClock.endAIRequest(second);
  expect(sessionClock.turnElapsed("ai-thinking")).toBe(0);
  sessionClock.beginAIRequest(first, 0);
  sessionClock.reset();
  expect(sessionClock.turnElapsed("ai-thinking")).toBe(0);
  // Before the game clock starts, a human turn has not begun.
  expect(new SessionClock(true, clock.now).turnElapsed("human-turn")).toBe(0);
  const untimed = new SessionClock(false, clock.now);
  untimed.beginAIRequest(first, 0);
  expect(untimed.turnElapsed("ai-thinking")).toBeNull();
});

test("an answered AI turn keeps its time until the move is recorded", async () => {
  const clock = manualClock();
  const pending = deferredStrategy();
  const session = new SinglePlayerGame({
    game: new Game(), strategy: pending.strategy, humanSymbol: "O", aiSymbol: "X", settings: TIMED, now: clock.now,
  });
  await session.start();
  clock.time = 40;
  const move = session.playMove(4);
  clock.time = 65;
  pending.resolve(0);
  // Promise jobs between the engine's answer and the recorded move see ai-thinking.
  const seen: Array<number | null> = [];
  for (let job = 0; job < 10 && session.snapshot.phase === "ai-thinking"; job++) {
    seen.push(session.getTurnElapsedMs());
    await Promise.resolve();
  }
  expect(seen.length).toBeGreaterThan(1);
  expect(seen.every((elapsed) => elapsed === 25)).toBe(true);
  await move;
  expect(session.snapshot.timing?.playerTimeMs.X).toBe(25);
  expect(session.getTurnElapsedMs()).toBe(0);
  // The recorded move ends its request: the next AI turn starts from 0, not from the old request.
  const atThinking: Array<number | null> = [];
  session.on("ai-thinking", () => atThinking.push(session.getTurnElapsedMs()));
  clock.time = 90;
  const next = session.playMove(8);
  expect(atThinking).toEqual([0]);
  session.dispose();
  await next;
});

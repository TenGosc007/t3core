import type { MoveStrategy } from "@/ai/types";
import type { GameSettings } from "@/sessions/state/types";

import { expect, test } from "vitest";

import { Game } from "@/game/Game";
import { TicTacToe } from "@/index";
import { AIGame } from "@/sessions/AIGame";
import { PvPGame } from "@/sessions/PvPGame";
import { SinglePlayerGame } from "@/sessions/SinglePlayerGame";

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

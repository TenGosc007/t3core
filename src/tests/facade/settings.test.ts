import type { AIProvider } from "@/index";

import { expect, expectTypeOf, test } from "vitest";

import { TicTacToe } from "@/index";

const success = { status: "success", value: undefined };
const disabled = { status: "rejected", reason: "disabled" };

/** A provider whose replies the test releases, to keep an AI calculation pending. */
function heldProvider() {
  const pending: ((move: number) => void)[] = [];
  const provider: AIProvider<"held", object> = {
    id: "held",
    version: "1.0.0",
    supportedVariants: ["classic-3x3"],
    difficulties: [],
    defaultDifficulty: null,
    validateOptions: () => ({}),
    create: () => ({
      calculateMove: (input) => new Promise<number>((resolve) => {
        pending.push(() => resolve(input.rules.getLegalMoves(input.board, input.aiSymbol, input.lastMove)[0] ?? -1));
      }),
      dispose() {},
    }),
  };
  return { provider, releaseAll: () => pending.splice(0).forEach((release) => release(0)) };
}

test("defaults allow undo and pause without timing, as in 2.x", async () => {
  const game = new TicTacToe({ mode: "pvp" });
  expect(game.snapshot.settings).toEqual({ undo: true, pause: true, timing: false });
  expect(game.snapshot.timing).toBeNull();
  await game.start();
  await game.playMove(4);
  expect(game.snapshot).toMatchObject({ canUndo: true, undoTargets: [0] });
  expect(game.stop()).toEqual(success);
  expect(game.undo()).toEqual(success);
  game.dispose();
});

test("undo: false refuses undo and undoTo, and the snapshot offers no targets", async () => {
  const game = new TicTacToe({ mode: "pvp", undo: false });
  await game.start();
  for (const move of [4, 0]) await game.playMove(move);
  expect(game.snapshot).toMatchObject({ settings: { undo: false, pause: true }, canUndo: false, undoTargets: [] });
  expect(game.undo()).toEqual(disabled);
  expect(game.undoTo(0)).toEqual(disabled);
  // Even the current position, which undoTo() otherwise accepts as a no-op.
  expect(game.undoTo(2)).toEqual(disabled);
  expect(game.snapshot.movesCount).toBe(2);
  expect(game.stop()).toEqual(success);
  game.dispose();
});

test("pause: false refuses stop in every phase, while restart and undo still work", async () => {
  const game = new TicTacToe({ mode: "pvp", pause: false });
  expect(game.stop()).toEqual(disabled);
  await game.start();
  await game.playMove(4);
  expect(game.stop()).toEqual(disabled);
  expect(game.snapshot.phase).toBe("human-turn");
  expect(game.undo()).toEqual(success);
  expect(await game.restart()).toEqual(success);
  game.dispose();
});

test("disposal takes precedence over disabled actions", () => {
  const game = new TicTacToe({ mode: "pvp", undo: false, pause: false });
  game.dispose();
  for (const result of [game.stop(), game.undo(), game.undoTo(0)]) {
    expect(result).toEqual({ status: "rejected", reason: "disposed" });
  }
});

test("a disabled refusal does not cancel a pending AI calculation", async () => {
  const { provider, releaseAll } = heldProvider();
  const game = new TicTacToe({
    mode: "singleplayer", undo: false, pause: false, aiProviders: [provider], ai: { engine: "held" },
  });
  await game.start();
  const move = game.playMove(4);
  await Promise.resolve();
  expect(game.snapshot.phase).toBe("ai-thinking");
  expect(game.stop()).toEqual(disabled);
  expect(game.undo()).toEqual(disabled);
  releaseAll();
  expect(await move).toEqual(success);
  expect(game.snapshot).toMatchObject({ phase: "human-turn", movesCount: 2 });
  game.dispose();
});

test("timing requires undo and pause to be disabled", () => {
  const invalid: unknown[] = [
    { mode: "pvp", timing: true },
    { mode: "pvp", timing: true, undo: false },
    { mode: "pvp", timing: true, pause: false },
    { mode: "singleplayer", timing: true, undo: true, pause: false },
  ];
  for (const options of invalid) {
    // @ts-expect-error JavaScript callers can pass any object.
    expect(() => new TicTacToe(options)).toThrow("Option timing requires undo: false and pause: false.");
  }
  const timed = new TicTacToe({ mode: "aivsai", timing: true, undo: false, pause: false });
  expect(timed.snapshot.settings).toEqual({ undo: false, pause: false, timing: true });
  timed.dispose();
});

test("the settings must be booleans; undefined keeps the default", () => {
  for (const key of ["undo", "pause", "timing"]) {
    // A computed key hides the value from TypeScript, as JavaScript callers would.
    expect(() => new TicTacToe({ mode: "pvp", [key]: "yes" })).toThrow(`Option ${key} must be a boolean.`);
  }
  const game = new TicTacToe({ mode: "pvp", undo: undefined, pause: undefined, timing: undefined });
  expect(game.snapshot.settings).toEqual({ undo: true, pause: true, timing: false });
  game.dispose();
});

test("the settings object is frozen and shared by every snapshot of the game", async () => {
  const game = new TicTacToe({ mode: "pvp", undo: false });
  const { settings } = game.snapshot;
  expect(Object.isFrozen(settings)).toBe(true);
  await game.start();
  await game.playMove(0);
  await game.restart();
  game.dispose();
  expect(game.snapshot.settings).toBe(settings);
});

test("getTurnElapsedMs reads a timed turn without publishing and is null without timing", async () => {
  const { provider, releaseAll } = heldProvider();
  const timed = new TicTacToe({
    mode: "singleplayer", undo: false, pause: false, timing: true,
    aiProviders: [provider], ai: { engine: "held" },
  });
  expectTypeOf(timed.getTurnElapsedMs()).toEqualTypeOf<number | null>();
  // Bound like getSnapshot, so a timer can call it without the instance.
  const { getTurnElapsedMs } = timed;
  expect(getTurnElapsedMs).toBe(timed.getTurnElapsedMs);
  await timed.start();
  expect(getTurnElapsedMs()).toBeGreaterThanOrEqual(0);
  const notifications: string[] = [];
  timed.subscribe(() => notifications.push(timed.snapshot.phase));
  expect(timed.getTurnElapsedMs()).toBeGreaterThanOrEqual(0);
  const move = timed.playMove(4);
  expect(timed.snapshot.phase).toBe("ai-thinking");
  const before = notifications.length;
  expect(timed.getTurnElapsedMs()).toBeGreaterThanOrEqual(0);
  expect(notifications).toHaveLength(before);
  releaseAll();
  await move;
  timed.dispose();
  expect(timed.getTurnElapsedMs()).toBe(0);

  for (const game of [
    new TicTacToe({ mode: "pvp" }),
    new TicTacToe({ mode: "aivsai", aiPlayers: [{ seed: 1 }, { seed: 2 }] }),
  ]) {
    expect(game.getTurnElapsedMs()).toBeNull();
    game.dispose();
  }
});

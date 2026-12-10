import type { PvPInstance } from "@/index";

import { expect, test } from "vitest";

import { TicTacToe } from "@/index";

import { createProvider } from "./providers.helpers";

/** AI players that pick the first or last legal cell, so every game is predictable. */
function choice(prefer: "first" | "last") {
  return { aiProviders: [createProvider("choice").provider], ai: { engine: "choice" as const, prefer } };
}

/** Records every gameplay event as a compact string. */
function record(game: Pick<PvPInstance, "on">): string[] {
  const events: string[] = [];
  game.on("turn", ({ player }) => events.push("turn:" + player));
  game.on("move", ({ player, position }) => events.push("move:" + player + ":" + position));
  game.on("ai-thinking", ({ player }) => events.push("ai-thinking:" + player));
  game.on("finished", ({ result }) => events.push("finished:" + result.status));
  return events;
}

test("PvP emits turn after start and each move, and finished instead of turn on a win", async () => {
  const game = new TicTacToe({ mode: "pvp" });
  const events = record(game);
  await game.start();
  for (const move of [0, 3, 1, 4]) await game.playMove(move);
  expect(events).toEqual([
    "turn:O", "move:O:0", "turn:X", "move:X:3", "turn:O", "move:O:1", "turn:X", "move:X:4", "turn:O",
  ]);
  events.length = 0;
  expect(await game.playMove(2)).toEqual({ status: "success", value: undefined });
  expect(events).toEqual(["move:O:2", "finished:win"]);
});

test("singleplayer emits the human move, then the AI's thinking, move and the human's turn", async () => {
  const game = new TicTacToe({ mode: "singleplayer", ...choice("first") });
  const events = record(game);
  await game.start();
  await game.playMove(4);
  expect(events).toEqual(["turn:O", "move:O:4", "ai-thinking:X", "move:X:0", "turn:O"]);
});

test("singleplayer with the human as X opens with the AI on start", async () => {
  const game = new TicTacToe({ mode: "singleplayer", humanSymbol: "X", ...choice("first") });
  const events = record(game);
  await game.start();
  expect(events).toEqual(["ai-thinking:O", "move:O:0", "turn:X"]);
});

test("a winning human move emits finished and never asks the AI", async () => {
  const game = new TicTacToe({ mode: "singleplayer", ...choice("last") });
  await game.start();
  await game.playMove(0); // AI: 8
  await game.playMove(1); // AI: 7
  const events = record(game);
  expect(await game.playMove(2)).toEqual({ status: "success", value: undefined });
  expect(events).toEqual(["move:O:2", "finished:win"]);
  expect(game.snapshot.gameStatus).toMatchObject({ status: "win", winner: "O" });
});

test("AI-vs-AI run emits every move and one final finished", async () => {
  const custom = createProvider("choice");
  const game = new TicTacToe({
    mode: "aivsai", aiProviders: [custom.provider],
    aiPlayers: [{ engine: "choice", prefer: "first" }, { engine: "choice", prefer: "first" }],
  });
  const events = record(game);
  const result = await game.run();
  expect(result).toEqual({ status: "success", value: game.snapshot.gameStatus });
  const moves = events.filter((event) => event.startsWith("move:"));
  expect(moves).toHaveLength(game.snapshot.movesCount);
  expect(events.filter((event) => event.startsWith("finished:"))).toEqual([events[events.length - 1]]);
});

test.each([
  ["not_started", async () => {
    const game = new TicTacToe({ mode: "singleplayer", ...choice("first") });
    return { game, act: () => game.playMove(0) };
  }],
  ["invalid_index", async () => {
    const game = new TicTacToe({ mode: "singleplayer", ...choice("first") });
    await game.start();
    return { game, act: () => game.playMove(9) };
  }],
  ["already_selected", async () => {
    const game = new TicTacToe({ mode: "singleplayer", ...choice("first") });
    await game.start();
    await game.playMove(4);
    return { game, act: () => game.playMove(4) };
  }],
] as const)("a %s refusal changes nothing and starts no AI", async (reason, arrange) => {
  const { game, act } = await arrange();
  const snapshot = game.getSnapshot();
  const events = record(game);
  expect(await act()).toEqual({ status: "rejected", reason });
  expect(events).toEqual([]);
  expect(game.getSnapshot()).toBe(snapshot);
});

test("a second AI-vs-AI step while one is calculating is busy", async () => {
  let resolve: (move: number) => void = () => {};
  const custom = createProvider("slow");
  const provider = { ...custom.provider, create: () => ({
    calculateMove: () => new Promise<number>((accept) => { resolve = accept; }),
    dispose: () => {},
  }) };
  const game = new TicTacToe({
    mode: "aivsai", aiProviders: [provider],
    aiPlayers: [{ engine: "slow", prefer: "first" }, { engine: "slow", prefer: "first" }],
  });
  const first = game.step();
  expect(await game.step()).toEqual({ status: "rejected", reason: "busy" });
  resolve(4);
  expect(await first).toEqual({ status: "success", value: undefined });
  expect(game.snapshot.movesCount).toBe(1);
});

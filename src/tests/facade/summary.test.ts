import type { AIProvider, GameSummary } from "@/index";

import { expect, test } from "vitest";

import { summarizeGame, TicTacToe } from "@/index";

/** Random-looking 5x5 game that ends in a draw with seven empty cells, without a win. */
const EARLY_DRAW_5X5 = [2, 11, 8, 12, 13, 20, 6, 1, 15, 18, 17, 7, 21, 0, 19, 23, 22, 9];

/** An AI that plays the given cells in order, for scripted singleplayer games. */
function scripted(moves: readonly number[]): AIProvider<"script", object> {
  return {
    id: "script",
    version: "1.0.0",
    supportedVariants: ["classic-3x3"],
    difficulties: [],
    defaultDifficulty: null,
    validateOptions: () => ({}),
    create: () => {
      let next = 0;
      return { calculateMove: async () => moves[next++] ?? -1, dispose() {} };
    },
  };
}

async function playPvp(moves: readonly number[], variant: "classic-3x3" | "four-in-row-5x5" = "classic-3x3") {
  const game = new TicTacToe({ mode: "pvp", variant });
  await game.start();
  for (const move of moves) await game.playMove(move);
  return game;
}

/** Plays a scripted singleplayer game in which the human has O. */
async function playSingle(human: readonly number[], ai: readonly number[]) {
  const game = new TicTacToe({ mode: "singleplayer", aiProviders: [scripted(ai)], ai: { engine: "script" } });
  await game.start();
  for (const move of human) await game.playMove(move);
  return game;
}

function deeplyFrozen(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return true;
  return Object.isFrozen(value) && Object.values(value).every(deeplyFrozen);
}

test("a running game has no summary", async () => {
  const game = new TicTacToe({ mode: "pvp" });
  expect(summarizeGame(game.snapshot)).toBeNull();
  await game.start();
  await game.playMove(4);
  expect(summarizeGame(game.snapshot)).toBeNull();
  game.dispose();
});

test("a PvP win reports the winner, the lines, the moves and the cells of each player", async () => {
  // O plays 2, 0 and 1: its cells are reported in ascending order.
  const game = await playPvp([2, 3, 0, 4, 1]);
  const summary = summarizeGame(game.snapshot);
  expect(summary).toEqual({
    schemaVersion: 2,
    mode: "pvp",
    variant: "classic-3x3",
    settings: { undo: true, pause: true, timing: false },
    result: "win",
    winner: "O",
    endReason: "line",
    humanSymbol: null,
    localSymbol: null,
    outcome: null,
    winningLines: [[0, 1, 2]],
    totalMoves: 5,
    movesToWin: 3,
    gameTimeMs: null,
    players: {
      O: { moves: 3, cells: [0, 1, 2], boardShare: 3 / 9, smallBoardsWon: null, timeMs: null, ai: null },
      X: { moves: 2, cells: [3, 4], boardShare: 2 / 9, smallBoardsWon: null, timeMs: null, ai: null },
    },
    board: { rows: 3, columns: 3, totalCells: 9, occupiedCells: 5, emptyCells: 4, fillRatio: 5 / 9 },
  } satisfies GameSummary);
  expect(deeplyFrozen(summary)).toBe(true);
  expect(JSON.parse(JSON.stringify(summary))).toEqual(summary);
  game.dispose();
});

test("an early draw on 5x5 has no winner and leaves part of the board empty", async () => {
  const game = await playPvp(EARLY_DRAW_5X5, "four-in-row-5x5");
  expect(summarizeGame(game.snapshot)).toMatchObject({
    variant: "four-in-row-5x5",
    result: "draw",
    winner: null,
    endReason: "position",
    winningLines: [],
    totalMoves: 18,
    movesToWin: null,
    players: { O: { moves: 9, boardShare: 0.36 }, X: { moves: 9, boardShare: 0.36 } },
    board: { rows: 5, columns: 5, totalCells: 25, occupiedCells: 18, emptyCells: 7, fillRatio: 0.72 },
  });
  game.dispose();
});

test("singleplayer reports the outcome from the human's point of view", async () => {
  const games = [
    { human: [0, 1, 2], ai: [3, 4], outcome: "win", winner: "O" },
    { human: [0, 1, 6], ai: [3, 4, 5], outcome: "loss", winner: "X" },
    { human: [0, 8, 6, 5, 1], ai: [4, 2, 3, 7], outcome: "draw", winner: null },
  ];
  for (const { human, ai, outcome, winner } of games) {
    const game = await playSingle(human, ai);
    expect(summarizeGame(game.snapshot)).toMatchObject({
      mode: "singleplayer", humanSymbol: "O", outcome, winner,
      players: { O: { ai: null }, X: { ai: { engine: "external", provider: "script" } } },
    });
    game.dispose();
  }
});

test("AI-vs-AI summaries describe both engines", async () => {
  const game = new TicTacToe({
    mode: "aivsai",
    aiPlayers: [{ difficulty: "expert", seed: 1 }, { engine: "random", seed: 2 }],
  });
  await game.run();
  const summary = summarizeGame(game.snapshot);
  expect(summary?.players.O.ai).toEqual({ engine: "alphabeta", difficulty: "expert", custom: null, seed: 1 });
  expect(summary?.players.X.ai).toEqual({ engine: "random", difficulty: null, custom: null, seed: 2 });
  expect(summary?.outcome).toBeNull();
  game.dispose();
});

test("with timing, the summary carries the measured times", async () => {
  const game = new TicTacToe({ mode: "pvp", undo: false, pause: false, timing: true });
  await game.start();
  for (const move of [0, 3, 1, 4, 2]) await game.playMove(move);
  const { timing } = game.snapshot;
  const summary = summarizeGame(game.snapshot);
  expect(timing).not.toBeNull();
  expect(summary).toMatchObject({
    settings: { undo: false, pause: false, timing: true },
    gameTimeMs: timing?.gameTimeMs,
    players: { O: { timeMs: timing?.playerTimeMs.O }, X: { timeMs: timing?.playerTimeMs.X } },
  });
  game.dispose();
});

test("a snapshot stored before 4.0, without the ultimate field, has the same summary", async () => {
  const game = await playPvp([0, 3, 1, 4, 2]);
  const { ultimate: _, localSymbol: _local, ...stored } = game.snapshot;
  expect(Reflect.apply(summarizeGame, undefined, [stored])).toEqual(summarizeGame(game.snapshot));
  game.dispose();
});

test("a win stored before 5.0, without a reason, was won by a line", async () => {
  const game = await playPvp([0, 3, 1, 4, 2]);
  const stored = { ...game.snapshot, gameStatus: { status: "win", winner: "O", lines: [[0, 1, 2]] } };
  expect(Reflect.apply(summarizeGame, undefined, [stored])).toEqual(summarizeGame(game.snapshot));
  game.dispose();
});

test("a draw stored before 5.0, without a reason, was drawn by the position", async () => {
  const game = await playPvp(EARLY_DRAW_5X5, "four-in-row-5x5");
  const stored = { ...game.snapshot, gameStatus: { status: "draw" } };
  expect(Reflect.apply(summarizeGame, undefined, [stored])).toEqual(summarizeGame(game.snapshot));
  game.dispose();
});

test("the summary follows the snapshot: undo reopens the game, disposal keeps the result", async () => {
  const game = await playPvp([0, 3, 1, 4, 2]);
  const finished = game.snapshot;
  expect(game.undo()).toMatchObject({ status: "success" });
  expect(summarizeGame(game.snapshot)).toBeNull();
  await game.playMove(2);
  game.dispose();
  expect(game.snapshot.phase).toBe("disposed");
  expect(summarizeGame(game.snapshot)).toEqual(summarizeGame(finished));
});

import { expect, test } from "vitest";

import { TicTacToe } from "@/index";

/** Random-looking 5x5 game that ends in a draw with seven empty cells, without a win. */
const EARLY_DRAW_5X5 = [2, 11, 8, 12, 13, 20, 6, 1, 15, 18, 17, 7, 21, 0, 19, 23, 22, 9];

test("the larger boards are listed for every mode with alpha-beta as the default engine", () => {
  expect(TicTacToe.getVariants().map(({ id, rows, winLength, drawRule }) => [id, rows, winLength, drawRule])).toEqual([
    ["classic-3x3", 3, 3, "full-board"],
    ["four-in-row-5x5", 5, 4, "no-winnable-line"],
    ["five-in-row-7x7", 7, 5, "no-winnable-line"],
    ["gomoku-15x15", 15, 5, "no-winnable-line"],
    ["ultimate-9x9", 9, 3, "no-winnable-line"],
    ["vanishing-3x3", 3, 3, "repetition"],
    ["vanishing-5x5", 5, 4, "repetition"],
    ["vanishing-7x7", 7, 5, "repetition"],
  ]);
  for (const [variant, maxDepth] of [["four-in-row-5x5", 9], ["five-in-row-7x7", 6], ["gomoku-15x15", 4]] as const) {
    const capabilities = TicTacToe.getCapabilities({ variant });
    expect(capabilities.modes).toEqual(["pvp", "singleplayer", "aivsai", "remote"]);
    expect(capabilities.defaultAIEngine).toBe("alphabeta");
    expect(capabilities.aiEngines.map(({ id }) => id)).toEqual(["alphabeta", "mcts", "random"]);
    expect(capabilities.aiEngines[0]?.customParameters).toEqual({
      maxDepth: { type: "integer", min: 1, max: maxDepth, default: 2 },
      mistakeRate: { type: "number", min: 0, max: 1, default: 0.15 },
    });
  }
});

test("custom difficulty depths are checked against the variant's range", () => {
  const build = (variant: "four-in-row-5x5" | "five-in-row-7x7" | "gomoku-15x15", maxDepth: number) => () => new TicTacToe({
    mode: "singleplayer", variant, ai: { difficulty: "custom", custom: { maxDepth } },
  }).dispose();
  expect(build("four-in-row-5x5", 9)).not.toThrow();
  expect(build("four-in-row-5x5", 10)).toThrow(RangeError);
  expect(build("five-in-row-7x7", 6)).not.toThrow();
  expect(build("five-in-row-7x7", 7)).toThrow(RangeError);
  expect(build("gomoku-15x15", 4)).not.toThrow();
  expect(build("gomoku-15x15", 5)).toThrow(RangeError);
});

test("a game ends in a draw once no line can be completed, and undo resumes it", async () => {
  const game = new TicTacToe({ mode: "pvp", variant: "four-in-row-5x5" });
  const finished: unknown[] = [];
  game.on("finished", ({ result }) => finished.push(result));
  await game.start();
  for (const move of EARLY_DRAW_5X5.slice(0, -1)) {
    expect(await game.playMove(move)).toEqual({ status: "success", value: undefined });
  }
  expect(game.snapshot.phase).toBe("human-turn");
  await game.playMove(EARLY_DRAW_5X5[EARLY_DRAW_5X5.length - 1] ?? -1);

  const snapshot = game.snapshot;
  expect(finished).toEqual([{ status: "draw", reason: "position" }]);
  expect(snapshot).toMatchObject({ phase: "finished", gameStatus: { status: "draw", reason: "position" }, canPlay: false, legalMoves: [] });
  expect(snapshot.board.filter((field) => typeof field === "number")).toHaveLength(7);
  const empty = snapshot.board.findIndex((field) => typeof field === "number");
  expect(await game.playMove(empty)).toEqual({ status: "rejected", reason: "game_finished" });

  expect(game.undo()).toMatchObject({ status: "success" });
  expect(game.snapshot).toMatchObject({ phase: "human-turn", gameStatus: { status: "running" }, canPlay: true });
  expect(game.snapshot.legalMoves).toHaveLength(8);
  game.dispose();
});

test("singleplayer on 7x7 answers the human with a move next to the existing symbols", async () => {
  const game = new TicTacToe({ mode: "singleplayer", variant: "five-in-row-7x7", ai: { difficulty: "hard" } });
  await game.start();
  expect(await game.playMove(24)).toEqual({ status: "success", value: undefined });
  const reply = game.snapshot.moves[1];
  expect(reply?.player).toBe("X");
  const position = reply?.position ?? -1;
  expect(Math.max(Math.abs(Math.floor(position / 7) - 3), Math.abs((position % 7) - 3))).toBe(1);
  expect(game.snapshot.phase).toBe("human-turn");
  game.dispose();
});

import { expect, test, vi } from "vitest";

import { TicTacToe } from "@/index";

test.each([
  [{ mode: "pvp" }, ["start", "playMove"], ["step", "run"]],
  [{ mode: "singleplayer" }, ["start", "playMove"], ["step", "run"]],
  [{ mode: "aivsai" }, ["step", "run"], ["start", "playMove"]],
] as const)("%o exposes only its mode's actions", (options, present, absent) => {
  const game = new TicTacToe(options);
  expect(game.mode).toBe(options.mode);
  for (const action of present) expect(typeof Reflect.get(game, action)).toBe("function");
  for (const action of absent) expect(action in game).toBe(false);
  game.dispose();
});

test("off removes only the specified gameplay handler", async () => {
  const game = new TicTacToe({ mode: "pvp" });
  const removed = vi.fn();
  const retained = vi.fn();
  await game.start();
  game.on("move", removed);
  game.on("move", retained);

  await game.playMove(0);
  game.off("move", removed);
  await game.playMove(1);

  expect(removed).toHaveBeenCalledExactlyOnceWith({ player: "O", position: 0, removed: null });
  expect(retained.mock.calls).toEqual([
    [{ player: "O", position: 0, removed: null }],
    [{ player: "X", position: 1, removed: null }],
  ]);
});

test("restart() clears the board and immediately allows a new game", async () => {
  const game = new TicTacToe({ mode: "pvp" });
  await game.start();
  await game.playMove(0);
  await game.restart();
  expect(game.movesCount).toBe(0);
  expect(game.snapshot.phase).toBe("human-turn");
  expect((await game.playMove(0)).status).toBe("success");
});

test("restart continues the seeded random sequence while a fresh instance replays it", async () => {
  const createGame = () => new TicTacToe({
    mode: "singleplayer",
    humanSymbol: "X",
    ai: { engine: "random", seed: 42 },
  });
  const game = createGame();
  expect(await game.start()).toEqual({ status: "success", value: undefined });
  expect(game.board.indexOf("O")).toBe(5);

  expect(await game.restart()).toEqual({ status: "success", value: undefined });
  expect(game.board.indexOf("O")).toBe(4);

  const fresh = createGame();
  expect(await fresh.start()).toEqual({ status: "success", value: undefined });
  expect(fresh.board.indexOf("O")).toBe(5);
});

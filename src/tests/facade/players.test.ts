import type { AIProvider } from "@/index";

import { expect, test } from "vitest";

import { TicTacToe } from "@/index";

const firstLegal: AIProvider<"first", { difficulty?: string; seed?: number }> = {
  id: "first",
  version: "1.0.0",
  supportedVariants: ["classic-3x3"],
  difficulties: ["fast"],
  defaultDifficulty: "fast",
  acceptsSeed: true,
  validateOptions: () => ({}),
  create: () => ({
    calculateMove: async (input) => input.rules.getLegalMoves(input.board, input.aiSymbol, input.lastMove)[0] ?? -1,
    dispose() {},
  }),
};

test("PvP has no AI players", () => {
  const game = new TicTacToe({ mode: "pvp" });
  expect(game.snapshot.players).toEqual({ O: null, X: null });
  game.dispose();
});

test("singleplayer describes the AI on the symbol the human does not play, with the default difficulty", () => {
  const asO = new TicTacToe({ mode: "singleplayer" });
  expect(asO.snapshot.players).toEqual({
    O: null,
    X: { engine: "alphabeta", difficulty: "normal", custom: null, seed: null },
  });
  const asX = new TicTacToe({ mode: "singleplayer", humanSymbol: "X", ai: { engine: "mcts", difficulty: "hard", seed: 7 } });
  expect(asX.snapshot.players).toEqual({
    O: { engine: "mcts", difficulty: "hard", custom: null, seed: 7 },
    X: null,
  });
  for (const game of [asO, asX]) game.dispose();
});

test("custom difficulties report every parameter, with defaults filled in", () => {
  const game = new TicTacToe({
    mode: "aivsai",
    variant: "five-in-row-7x7",
    aiPlayers: [
      { difficulty: "custom", custom: { maxDepth: 3 } },
      { engine: "mcts", difficulty: "custom", custom: { iterations: 3000 }, seed: 2 },
    ],
  });
  const { O, X } = game.snapshot.players;
  expect(O).toEqual({ engine: "alphabeta", difficulty: "custom", custom: { maxDepth: 3, mistakeRate: 0.15 }, seed: null });
  expect(X).toEqual({ engine: "mcts", difficulty: "custom", custom: { iterations: 3000, exploration: 1.4 }, seed: 2 });
  game.dispose();
});

test("random has no difficulty, and providers from aiProviders are reported as external with their ID", () => {
  const game = new TicTacToe({
    mode: "aivsai",
    aiProviders: [firstLegal],
    aiPlayers: [{ engine: "random", seed: 1 }, { engine: "first", difficulty: "fast", seed: 3 }],
  });
  expect(game.snapshot.players).toEqual({
    O: { engine: "random", difficulty: null, custom: null, seed: 1 },
    X: { engine: "external", difficulty: null, custom: null, seed: null, provider: "first" },
  });
  game.dispose();
});

test("each external seat has its own frozen description that lasts for the whole game", async () => {
  const game = new TicTacToe({
    mode: "aivsai",
    aiProviders: [firstLegal],
    aiPlayers: [{ engine: "first" }, { engine: "first" }],
  });
  const { players } = game.snapshot;
  expect(players.O).toEqual(players.X);
  expect(players.O).not.toBe(players.X);
  expect(Object.isFrozen(players.O) && Object.isFrozen(players.X)).toBe(true);
  await game.run();
  await game.restart();
  expect(game.snapshot.players).toBe(players);
  game.dispose();
  expect(game.snapshot.players).toBe(players);
});

test("every built-in engine can be described on every variant", () => {
  const configs = { alphabeta: { engine: "alphabeta" }, mcts: { engine: "mcts" }, random: { engine: "random" } } as const;
  for (const { id: variant } of TicTacToe.getVariants({ mode: "aivsai" })) {
    for (const { id: engine } of TicTacToe.getCapabilities({ variant }).aiEngines) {
      // A new built-in engine needs a summary shape and an entry here.
      if (engine !== "alphabeta" && engine !== "mcts" && engine !== "random") throw new Error("Unexpected " + engine);
      const config = configs[engine];
      const game = new TicTacToe({ mode: "aivsai", variant, aiPlayers: [config, config] });
      expect(game.snapshot.players.O?.engine).toBe(engine);
      game.dispose();
    }
  }
});

test("the players object is frozen and shared by every snapshot of the game", async () => {
  const game = new TicTacToe({ mode: "aivsai", aiPlayers: [{ seed: 1 }, { seed: 2 }] });
  const { players } = game.snapshot;
  expect(Object.isFrozen(players)).toBe(true);
  expect(Object.isFrozen(players.O)).toBe(true);
  await game.run();
  await game.restart();
  game.dispose();
  expect(game.snapshot.players).toBe(players);
});

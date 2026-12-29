import type { AIProvider } from "@/index";

import { expect, test } from "vitest";

import { TicTacToe } from "@/index";

const firstLegal: AIProvider<"first", { difficulty?: string; custom?: object; seed?: number }> = {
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
    X: { engine: "external", difficulty: null, custom: null, seed: null, provider: "first",
      configuration: { difficulty: "fast", custom: null, seed: 3 } },
  });
  game.dispose();
});

test("an external engine reports its default difficulty and its custom parameters with defaults", () => {
  const leveled = {
    ...firstLegal, customParameters: { "classic-3x3": { depth: { type: "integer", min: 1, max: 5, default: 2 } } },
  } as const;
  const game = new TicTacToe({
    mode: "aivsai",
    aiProviders: [leveled],
    aiPlayers: [{ engine: "first" }, { engine: "first", difficulty: "custom", custom: {}, seed: 4 }],
  });
  const { O, X } = game.snapshot.players;
  expect(O).toMatchObject({ configuration: { difficulty: "fast", custom: null, seed: null } });
  expect(X).toMatchObject({ configuration: { difficulty: "custom", custom: { depth: 2 }, seed: 4 } });
  const configuration = X?.engine === "external" ? X.configuration : undefined;
  expect(Object.isFrozen(configuration) && Object.isFrozen(configuration?.custom)).toBe(true);
  game.dispose();
});

test("an external engine reports only declared settings, even when its validation changes the options", () => {
  const plain: AIProvider<"plain", { seed?: number; secret?: string }> = {
    id: "plain",
    version: "1.0.0",
    supportedVariants: ["classic-3x3"],
    difficulties: [],
    defaultDifficulty: null,
    validateOptions: () => ({}),
    create: firstLegal.create,
  };
  const changing: typeof firstLegal = {
    ...firstLegal,
    validateOptions: (options) => Object.assign(Object(options), { difficulty: "changed", seed: 99 }),
  };
  const game = new TicTacToe({
    mode: "aivsai",
    aiProviders: [plain, changing],
    aiPlayers: [{ engine: "plain", seed: 5, secret: "key" }, { engine: "first", seed: 6 }],
  });
  const { O, X } = game.snapshot.players;
  // Without acceptsSeed the option can mean anything, so it is not reported.
  expect(O).toMatchObject({ provider: "plain", configuration: { difficulty: null, custom: null, seed: null } });
  expect(JSON.stringify(O)).not.toContain("key");
  expect(X).toMatchObject({ configuration: { difficulty: "fast", seed: 6 } });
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

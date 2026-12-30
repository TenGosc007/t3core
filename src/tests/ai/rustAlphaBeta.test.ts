import type { AIProvider, AIStrategy, AivsAiInstance, BoardField, BoardSnapshot, GameMove, PlayerSymbol } from "@/index";
import type { RustEngineId } from "@/rust";
import type { GameStrategy } from "@/strategies/strategies.types";

import { afterEach, expect, expectTypeOf, test, vi } from "vitest";

import { BUILTIN_PROVIDERS } from "@/ai/providers/builtins";
import { mulberry32, pickRandom } from "@/ai/rng";
import { AI_DIFFICULTIES, replayBoard, summarizeGame, TicTacToe, VARIANT_IDS } from "@/index";
import { isRustEngineId, RUST_ENGINE_IDS, rustAlphaBeta, rustEngines } from "@/rust";
import { classic3x3Strategy } from "@/strategies/variants/classic3x3";
import { fiveInRow7x7Strategy, fourInRow5x5Strategy, gomoku15x15Strategy } from "@/strategies/variants/nInRow";
import { ultimateStrategy } from "@/strategies/variants/ultimate";
import { vanishing3x3Strategy, vanishing5x5Strategy, vanishing7x7Strategy } from "@/strategies/variants/vanishing";

const EMPTY: BoardSnapshot = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/** Every running position reachable by legal play, with the symbol to move. */
function reachablePositions(): Map<string, { board: BoardSnapshot; toMove: PlayerSymbol }> {
  const positions = new Map<string, { board: BoardSnapshot; toMove: PlayerSymbol }>();
  const visit = (board: BoardSnapshot, toMove: PlayerSymbol): void => {
    const key = board.join();
    if (positions.has(key) || classic3x3Strategy.getStatus(board).status !== "running") return;
    positions.set(key, { board, toMove });
    for (const move of classic3x3Strategy.getLegalMoves(board, toMove)) {
      const next: BoardField[] = [...board];
      next[move] = toMove;
      visit(next, toMove === "O" ? "X" : "O");
    }
  };
  visit(EMPTY, "O");
  return positions;
}

function strategy(provider: AIProvider | undefined, options: object): AIStrategy {
  if (provider === undefined) throw new Error("Expected a provider");
  return provider.create(provider.validateOptions(options));
}

function chooseMove(
  engine: AIStrategy, board: BoardSnapshot, aiSymbol: PlayerSymbol,
  { rules = classic3x3Strategy, signal = new AbortController().signal, moves = [] }: {
    rules?: GameStrategy; signal?: AbortSignal; moves?: readonly GameMove[];
  } = {},
) {
  return engine.calculateMove({
    board, aiSymbol, opponentSymbol: aiSymbol === "O" ? "X" : "O",
    gameStatus: { status: "running" }, lastMove: moves[moves.length - 1] ?? null, moves, variant: rules.descriptor, rules,
  }, { signal });
}

const MAX_PLIES = 230;

type RandomPosition = { board: BoardSnapshot; toMove: PlayerSymbol; moves: readonly GameMove[] };

/**
 * Every position of `games` seeded random games, from the empty board to the
 * end. Half of the moves go next to a symbol, so lines and threats appear.
 */
function randomPositions(rules: GameStrategy, games: number): RandomPosition[] {
  const { rows, columns } = rules.descriptor;
  const random = mulberry32(1);
  const positions: RandomPosition[] = [];
  for (let game = 0; game < games; game++) {
    let board: BoardField[] = Array.from({ length: rows * columns }, (_, cell) => cell + 1);
    let toMove: PlayerSymbol = "O";
    let moves: readonly GameMove[] = [];
    // Where symbols vanish, a random game can go on for hundreds of moves.
    while (rules.getStatus(board, moves).status === "running" && moves.length < MAX_PLIES) {
      positions.push({ board, toMove, moves });
      const current = board;
      const legal = rules.getLegalMoves(board, toMove, moves[moves.length - 1]);
      const nearby = legal.filter((move) => current.some((field, cell) => typeof field === "string" &&
        Math.abs(Math.floor(cell / columns) - Math.floor(move / columns)) <= 1 && Math.abs(cell % columns - move % columns) <= 1));
      const move = pickRandom(random() < 0.5 && nearby.length > 0 ? nearby : legal, random);
      moves = [...moves, { player: toMove, position: move }];
      board = [...replayBoard(rules.descriptor, moves)];
      toMove = toMove === "O" ? "X" : "O";
    }
  }
  return positions;
}

const typescriptAlphaBeta = BUILTIN_PROVIDERS.find(({ id }) => id === "alphabeta");
const custom = [1, 2, 3, 5, 9].map((maxDepth) => ({ difficulty: "custom", custom: { maxDepth, mistakeRate: 0.2 }, seed: maxDepth }));
const presets = AI_DIFFICULTIES.map((difficulty, seed) => ({ difficulty, seed }));

test.each([...presets, ...custom])("plays the moves of the TypeScript engine in every position: %o", async (options) => {
  // One strategy per engine for all positions: a different number of random
  // draws in any position would shift every later move.
  const typescript = strategy(typescriptAlphaBeta, options);
  const rust = strategy(rustAlphaBeta, options);
  const positions = reachablePositions();
  expect(positions.size).toBe(4520);
  const different: string[] = [];
  for (const [key, { board, toMove }] of positions) {
    const [expected, actual] = await Promise.all([chooseMove(typescript, board, toMove), chooseMove(rust, board, toMove)]);
    if (actual !== expected) different.push(`${key}: ${actual} instead of ${expected}`);
  }
  expect(different).toEqual([]);
});

const custom3 = { difficulty: "custom", custom: { maxDepth: 3, mistakeRate: 0.2 }, seed: 7 };
// A deep search on 15x15 takes TypeScript up to half a second, so it gets fewer positions.
const largeBoards = [
  ...[fourInRow5x5Strategy, fiveInRow7x7Strategy, ultimateStrategy].flatMap((rules) =>
    [...presets, custom3].map((options) => ({ rules, options, limit: 200 }))),
  ...[vanishing3x3Strategy, vanishing5x5Strategy, vanishing7x7Strategy].flatMap((rules) =>
    [...presets, custom3].map((options) => ({ rules, options, limit: 150 }))),
  ...[...presets, custom3].map((options) => ({
    rules: gomoku15x15Strategy, options, limit: { easy: 200, normal: 100, hard: 30, expert: 10 }[options.difficulty] ?? 30,
  })),
];

test.each(largeBoards)("plays the moves of the TypeScript engine on $rules.descriptor.id: $options", async ({ rules, options, limit }) => {
  const typescript = strategy(typescriptAlphaBeta, options);
  const rust = strategy(rustAlphaBeta, options);
  const all = randomPositions(rules, 12);
  const positions = all.filter((_, index) => index % Math.ceil(all.length / limit) === 0);
  const different: string[] = [];
  for (const { board, toMove, moves } of positions) {
    const [expected, actual] = await Promise.all([
      chooseMove(typescript, board, toMove, { rules, moves }), chooseMove(rust, board, toMove, { rules, moves }),
    ]);
    if (actual !== expected) different.push(`${board.join()}: ${actual} instead of ${expected}`);
  }
  expect(positions.length).toBeGreaterThan(5);
  expect(different).toEqual([]);
}, 30_000);

test("capabilities list the Rust engine next to the TypeScript one, on every variant", () => {
  for (const variant of VARIANT_IDS) {
    const { aiEngines } = TicTacToe.getCapabilities({ variant, aiProviders: rustEngines });
    const [typescript, rust] = aiEngines.filter(({ algorithm }) => algorithm === "alphabeta");
    expect(typescript).toMatchObject({ id: "alphabeta", implementation: "typescript" });
    expect(rust).toMatchObject({ id: "alphabeta-rust", implementation: "rust", acceptsSeed: true });
    expect(rust?.difficulties).toEqual(typescript?.difficulties);
    // Only the deepest custom search differs.
    const maxDepth = {
      "classic-3x3": 9, "four-in-row-5x5": 12, "five-in-row-7x7": 7, "gomoku-15x15": 6, "ultimate-9x9": 8,
      "vanishing-3x3": 17, "vanishing-5x5": 7, "vanishing-7x7": 5,
    }[variant];
    expect(rust?.customParameters).toEqual({
      ...typescript?.customParameters, maxDepth: { ...typescript?.customParameters?.maxDepth, max: maxDepth },
    });
  }
});

test("a custom Rust search goes deeper than the TypeScript one, but not past its own limit", async () => {
  const create = (engine: "alphabeta" | "alphabeta-rust", maxDepth: number) => new TicTacToe({
    mode: "singleplayer", variant: "gomoku-15x15", humanSymbol: "X", aiProviders: rustEngines,
    ai: engine === "alphabeta"
      ? { engine, difficulty: "custom", custom: { maxDepth } }
      : { engine, difficulty: "custom", custom: { maxDepth } },
  });
  const game = create("alphabeta-rust", 6);
  expect(await game.start()).toMatchObject({ status: "success" });
  game.dispose();
  expect(() => create("alphabeta", 5)).toThrow("maxDepth");
  expect(() => create("alphabeta-rust", 7)).toThrow("maxDepth");
});

test("ultimate-9x9 is played to its own depth limit, and a position without its last move is refused", async () => {
  const create = (maxDepth: number) => new TicTacToe({
    mode: "singleplayer", variant: "ultimate-9x9", humanSymbol: "X", aiProviders: rustEngines,
    ai: { engine: "alphabeta-rust", difficulty: "custom", custom: { maxDepth, mistakeRate: 0 } },
  });
  const game = create(8);
  await game.start();
  await game.playMove(game.snapshot.legalMoves[0] ?? -1);
  expect(game.snapshot).toMatchObject({ phase: "human-turn", movesCount: 3 });
  game.dispose();
  expect(() => create(9)).toThrow("maxDepth");

  const rules = ultimateStrategy;
  const board: BoardField[] = Array.from({ length: 81 }, (_, cell) => cell + 1);
  board[10] = "X";
  await expect(chooseMove(strategy(rustAlphaBeta, {}), board, "O", { rules })).rejects.toThrow("last move");
});

test("the ID list, the guard and the providers agree", () => {
  expectTypeOf<(typeof RUST_ENGINE_IDS)[number]>().toEqualTypeOf<RustEngineId>();
  expectTypeOf<(typeof rustEngines)[number]["id"]>().toEqualTypeOf<RustEngineId>();
  expect(rustEngines.map(({ id }) => id)).toEqual(RUST_ENGINE_IDS);
  for (const value of [RUST_ENGINE_IDS, rustEngines, rustAlphaBeta]) expect(Object.isFrozen(value)).toBe(true);
  expect(isRustEngineId("alphabeta-rust")).toBe(true);
  for (const value of ["alphabeta", "rust", "toString", "", null, 1]) expect(isRustEngineId(value)).toBe(false);
});

test("a whole game runs through the facade", async () => {
  const game = new TicTacToe({
    mode: "aivsai", aiProviders: rustEngines,
    aiPlayers: [{ engine: "alphabeta-rust", difficulty: "expert" }, { engine: "alphabeta", difficulty: "expert" }],
  });
  expect(await game.run()).toMatchObject({ status: "success", value: { status: "draw", reason: "position" } });
  expect(game.snapshot.players.O).toMatchObject({ engine: "external", provider: "alphabeta-rust" });
  game.dispose();
});

test("snapshots and summaries report the level, the custom parameters and the seed of the Rust engine", async () => {
  const game = new TicTacToe({
    mode: "aivsai", aiProviders: rustEngines,
    aiPlayers: [
      { engine: "alphabeta-rust", difficulty: "hard", seed: 2 },
      { engine: "alphabeta-rust", difficulty: "custom", custom: { maxDepth: 3 } },
    ],
  });
  await game.run();
  const { players } = game.snapshot;
  expect(players.O).toEqual({
    engine: "external", difficulty: null, custom: null, seed: null, provider: "alphabeta-rust",
    configuration: { difficulty: "hard", custom: null, seed: 2 },
  });
  expect(players.X).toMatchObject({
    configuration: { difficulty: "custom", custom: { maxDepth: 3, mistakeRate: 0.15 }, seed: null },
  });
  const summary = summarizeGame(game.snapshot);
  expect(summary?.players.O.ai).toBe(players.O);
  expect(JSON.parse(JSON.stringify(summary))).toEqual(summary);
  game.dispose();
});

test.each(VARIANT_IDS)("a whole game on %s runs through the facade as with the TypeScript engine", async (variant) => {
  const finish = async (game: AivsAiInstance) => {
    const result = await game.run();
    const { moves } = game.snapshot;
    game.dispose();
    return { result, moves };
  };
  const rust = await finish(new TicTacToe({
    mode: "aivsai", variant, aiProviders: rustEngines,
    aiPlayers: [{ engine: "alphabeta-rust", seed: 1 }, { engine: "alphabeta-rust", seed: 2 }],
  }));
  expect(rust.result).toMatchObject({ status: "success" });
  expect(rust).toEqual(await finish(new TicTacToe({ mode: "aivsai", variant, aiPlayers: [{ seed: 1 }, { seed: 2 }] })));
});

test("a position without the moves that led to it is refused where symbols vanish", async () => {
  const engine = strategy(rustAlphaBeta, {});
  const rules = vanishing3x3Strategy;
  const moves: GameMove[] = [{ player: "O", position: 0 }, { player: "X", position: 4 }];
  const board = replayBoard(rules.descriptor, moves);
  await expect(chooseMove(engine, board, "O", { rules })).rejects.toThrow(TypeError);
  await expect(chooseMove(engine, board, "O", { rules, moves: moves.slice(1) })).rejects.toThrow(TypeError);
  expect(await chooseMove(engine, board, "O", { rules, moves })).toBeTypeOf("number");
});

test("rejects boards it cannot search", async () => {
  const engine = strategy(rustAlphaBeta, {});
  await expect(chooseMove(engine, [1, 2, 3, 4], "O")).rejects.toThrow(RangeError);
  await expect(chooseMove(engine, ["X", "O", "X", "X", "O", "X", "O", "X", "O"], "O")).rejects.toThrow("no legal moves");
  const rules = fourInRow5x5Strategy;
  await expect(chooseMove(engine, EMPTY, "O", { rules })).rejects.toThrow(RangeError);
  const full: BoardSnapshot = Array.from({ length: 25 }, (_, cell) => cell % 2 === 0 ? "O" : "X");
  await expect(chooseMove(engine, full, "O", { rules })).rejects.toThrow("no legal moves");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

test("a request cancelled while the module loads keeps the random sequence", async () => {
  // A fresh copy of the entry, whose module is not loaded yet.
  vi.resetModules();
  const { rustAlphaBeta: fresh } = await import("@/rust.js");
  const options = { difficulty: "normal", seed: 3 };
  const engine = strategy(fresh, options);
  const controller = new AbortController();
  const cancelled = chooseMove(engine, EMPTY, "O", { signal: controller.signal });
  controller.abort();
  await expect(cancelled).rejects.toThrow("aborted");

  const reference = strategy(typescriptAlphaBeta, options);
  for (let move = 0; move < 10; move++) {
    expect(await chooseMove(engine, EMPTY, "O")).toBe(await chooseMove(reference, EMPTY, "O"));
  }
});

test("the first calculation does not make Node.js load its fetch implementation", async () => {
  vi.resetModules();
  const { rustEngines: fresh } = await import("@/rust.js");
  // Node.js loads fetch when one of these globals is first read, even by typeof.
  const read: string[] = [];
  const names = ["Request", "Response", "fetch"] as const;
  const originals = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  for (const name of names) {
    Object.defineProperty(globalThis, name, { configurable: true, get: () => void read.push(name) });
  }
  try {
    const game = new TicTacToe({ mode: "singleplayer", humanSymbol: "X", aiProviders: fresh, ai: { engine: "alphabeta-rust" } });
    expect(await game.start()).toMatchObject({ status: "success" });
    game.dispose();
  } finally {
    names.forEach((name, index) => {
      const original = originals[index];
      if (original) Object.defineProperty(globalThis, name, original);
    });
  }
  expect(read).toEqual([]);
});

test("a module that cannot start is reported, and the next calculation tries again", async () => {
  vi.resetModules();
  const { rustEngines: fresh } = await import("@/rust.js");
  // What a Content Security Policy without 'wasm-unsafe-eval' does.
  vi.stubGlobal("WebAssembly", {
    instantiate: () => Promise.reject(new Error("blocked by CSP")),
  });
  const game = new TicTacToe({ mode: "singleplayer", humanSymbol: "X", aiProviders: fresh, ai: { engine: "alphabeta-rust" } });
  const failed = await game.start();
  expect(failed).toMatchObject({ status: "error", error: { code: "ai_initialization_failed" } });
  expect(failed.status === "error" && failed.error.message).toContain("blocked by CSP");
  vi.unstubAllGlobals();
  expect(await game.restart()).toMatchObject({ status: "success" });
  expect(game.movesCount).toBe(1);
  game.dispose();
});

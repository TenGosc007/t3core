import type { AIProvider, AIStrategy, BoardField, BoardSnapshot, PlayerSymbol } from "@/index";
import type { RustEngineId } from "@/rust";

import { afterEach, expect, expectTypeOf, test, vi } from "vitest";

import { BUILTIN_PROVIDERS } from "@/ai/providers/builtins";
import { AI_DIFFICULTIES, TicTacToe, VARIANT_IDS } from "@/index";
import { isRustEngineId, RUST_ENGINE_IDS, rustAlphaBeta, rustEngines } from "@/rust";
import { classic3x3Strategy } from "@/strategies/variants/classic3x3";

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

function chooseMove(engine: AIStrategy, board: BoardSnapshot, aiSymbol: PlayerSymbol, signal = new AbortController().signal) {
  return engine.calculateMove({
    board, aiSymbol, opponentSymbol: aiSymbol === "O" ? "X" : "O",
    gameStatus: { status: "running" }, variant: classic3x3Strategy.descriptor, rules: classic3x3Strategy,
  }, { signal });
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

test("capabilities list the Rust engine next to the TypeScript one, on its variants only", () => {
  const list = (variant: (typeof VARIANT_IDS)[number]) =>
    TicTacToe.getCapabilities({ variant, aiProviders: rustEngines }).aiEngines;
  const [typescript, rust] = list("classic-3x3").filter(({ algorithm }) => algorithm === "alphabeta");
  expect(typescript).toMatchObject({ id: "alphabeta", implementation: "typescript" });
  expect(rust).toMatchObject({ id: "alphabeta-rust", implementation: "rust", acceptsSeed: true });
  expect(rust?.difficulties).toEqual(typescript?.difficulties);
  expect(rust?.customParameters).toEqual(typescript?.customParameters);
  for (const variant of VARIANT_IDS) {
    expect(list(variant).some(({ id }) => id === "alphabeta-rust")).toBe(variant === "classic-3x3");
  }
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
  expect(await game.run()).toMatchObject({ status: "success", value: { status: "draw" } });
  expect(game.snapshot.players.O).toMatchObject({ engine: "external", provider: "alphabeta-rust" });
  game.dispose();
});

test("rejects boards it cannot search", async () => {
  const engine = strategy(rustAlphaBeta, {});
  await expect(chooseMove(engine, [1, 2, 3, 4], "O")).rejects.toThrow(RangeError);
  await expect(chooseMove(engine, ["X", "O", "X", "X", "O", "X", "O", "X", "O"], "O")).rejects.toThrow("no legal moves");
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
  const cancelled = chooseMove(engine, EMPTY, "O", controller.signal);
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

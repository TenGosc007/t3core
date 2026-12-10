import type { AIStrategy } from "@/index";

import { expect, test } from "vitest";

import { AIProviderError, TicTacToe } from "@/index";

import { createProvider } from "./providers.helpers";

/** A singleplayer game whose AI (O) opens with the given calculation on start(). */
function createGame(calculateMove: AIStrategy["calculateMove"]) {
  const custom = createProvider("choice");
  const provider = { ...custom.provider, create: () => ({ calculateMove, dispose: () => {} }) };
  return new TicTacToe({
    mode: "singleplayer", humanSymbol: "X", aiProviders: [provider],
    ai: { engine: "choice", prefer: "first" },
  });
}

/** Mirrors AIProviderError as another copy of t3core (the other build or version) defines it. */
class ForeignProviderError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "AIProviderError";
  }
}

test("a provider error from another copy of t3core keeps its code", async () => {
  const game = createGame(async () => { throw new ForeignProviderError("ai_timeout", "Budget exceeded"); });
  const result = await game.start();
  expect(result).toEqual({ status: "error", error: { code: "ai_timeout", message: "Budget exceeded" } });
  expect(result.status === "error" && Object.isFrozen(result.error)).toBe(true);
  expect(game.snapshot.error).toEqual({ code: "ai_timeout", message: "Budget exceeded" });
  game.dispose();
});

test.each([
  // @ts-expect-error JavaScript providers can pass any code.
  ["this build", () => new AIProviderError("oops", "Unknown failure")],
  ["another copy", () => new ForeignProviderError("oops", "Unknown failure")],
])("an unsupported provider error code from %s is reported as ai_failed", async (_source, createError) => {
  const game = createGame(async () => { throw createError(); });
  expect(await game.start()).toEqual({ status: "error", error: { code: "ai_failed", message: "Unknown failure" } });
  game.dispose();
});

test.each([
  ["a string", "Network down", "Network down"],
  ["a blank string", "   ", "AI strategy failed."],
  ["an error without a message", new Error(""), "AI strategy failed."],
  ["a cloned error object", { name: "Error", message: "Worker crashed" }, "Worker crashed"],
  ["a number", 42, "AI strategy failed."],
  ["undefined", undefined, "AI strategy failed."],
])("rejecting with %s gives a nonempty message", async (_label, cause, message) => {
  const game = createGame(() => Promise.reject(cause));
  expect(await game.start()).toEqual({ status: "error", error: { code: "ai_failed", message } });
  game.dispose();
});

test("a synchronous throw from a provider is an ai_failed action", async () => {
  const game = createGame(() => { throw new Error("Not initialized"); });
  expect(await game.start()).toEqual({ status: "error", error: { code: "ai_failed", message: "Not initialized" } });
  expect(game.snapshot.phase).toBe("error");
  game.dispose();
});

test("a plain move index returned by a JavaScript provider is played", async () => {
  // @ts-expect-error JavaScript providers may return the index without a promise.
  const game = createGame(() => 4);
  expect(await game.start()).toEqual({ status: "success", value: undefined });
  expect(game.snapshot.board[4]).toBe("O");
  expect(game.snapshot.phase).toBe("human-turn");
  game.dispose();
});

test("a plain non-numeric value returned by a JavaScript provider is an illegal AI move", async () => {
  // @ts-expect-error JavaScript providers may return any value.
  const game = createGame(() => "4");
  const result = await game.start();
  expect(result).toMatchObject({ status: "error", error: { code: "illegal_ai_move" } });
  expect(game.snapshot.board.includes("O")).toBe(false);
  game.dispose();
});

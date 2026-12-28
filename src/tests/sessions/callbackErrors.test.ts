import type { AIStrategy } from "@/index";

import { beforeEach, expect, test, vi } from "vitest";

import { TicTacToe } from "@/index";
import { reportUncaught } from "@/sessions/reportUncaught";

import { createProvider } from "../facade/providers.helpers";

vi.mock("@/sessions/reportUncaught", () => ({ reportUncaught: vi.fn() }));

const reported = vi.mocked(reportUncaught);
const success = { status: "success", value: undefined } as const;

beforeEach(() => {
  reported.mockClear();
});

/** A singleplayer game whose AI (X) plays the first legal cell. */
function singlePlayer(calculateMove?: AIStrategy["calculateMove"], humanSymbol: "O" | "X" = "O") {
  const custom = createProvider("choice");
  const provider = calculateMove === undefined
    ? custom.provider
    : { ...custom.provider, create: () => ({ calculateMove, dispose: () => {} }) };
  return new TicTacToe({
    mode: "singleplayer", humanSymbol, aiProviders: [provider], ai: { engine: "choice", prefer: "first" },
  });
}

test("a throwing subscriber is reported while later subscribers and events still run", async () => {
  const game = new TicTacToe({ mode: "pvp" });
  const error = new Error("UI");
  const later = vi.fn();
  const events: string[] = [];
  game.subscribe(() => { throw error; });
  game.subscribe(later);
  game.on("move", () => events.push("move"));
  game.on("turn", () => events.push("turn"));
  expect(await game.start()).toEqual(success);
  expect(await game.playMove(0)).toEqual(success);
  expect(game.snapshot.board[0]).toBe("O");
  expect(later).toHaveBeenCalledTimes(2);
  expect(events).toEqual(["turn", "move", "turn"]);
  expect(reported.mock.calls).toEqual([[error], [error]]);
});

test("a throwing event handler is reported while later handlers still run", async () => {
  const game = new TicTacToe({ mode: "pvp" });
  await game.start();
  const error = new Error("Sound");
  const later = vi.fn();
  game.on("move", () => { throw error; });
  game.on("move", later);
  expect(await game.playMove(4)).toEqual(success);
  expect(later).toHaveBeenCalledWith({ player: "O", position: 4, removed: null });
  expect(reported).toHaveBeenCalledExactlyOnceWith(error);
});

for (const source of ["subscriber", "event handler"] as const) {
  test(`a throwing ${source} in the AI turn does not interrupt the AI reply`, async () => {
    const game = singlePlayer();
    await game.start();
    const error = new Error("Spinner");
    if (source === "subscriber") {
      game.subscribe(() => { if (game.snapshot.phase === "ai-thinking") throw error; });
    } else {
      game.on("ai-thinking", () => { throw error; });
    }
    expect(await game.playMove(0)).toEqual(success);
    expect(game.snapshot).toMatchObject({ phase: "human-turn", movesCount: 2, error: null });
    expect(game.snapshot.board[1]).toBe("X");
    expect(reported).toHaveBeenCalledExactlyOnceWith(error);
  });
}

test("a subscriber exception while publishing an AI failure does not replace the AI error", async () => {
  const game = singlePlayer(async () => { throw new Error("AI"); }, "X");
  const error = new Error("UI");
  game.subscribe(() => { if (game.snapshot.phase === "error") throw error; });
  expect(await game.start()).toEqual({ status: "error", error: { code: "ai_failed", message: "AI" } });
  expect(game.snapshot).toMatchObject({ phase: "error", error: { code: "ai_failed", message: "AI" } });
  expect(reported).toHaveBeenCalledExactlyOnceWith(error);
});

test("dispose never throws and reports subscriber and provider cleanup exceptions in order", async () => {
  const custom = createProvider("choice");
  const cleanupError = new Error("Cleanup");
  const first = vi.fn(() => { throw cleanupError; });
  const second = vi.fn();
  let created = 0;
  const provider = { ...custom.provider, create: () => ({
    calculateMove: async () => 0,
    dispose: created++ === 0 ? first : second,
  }) };
  const game = new TicTacToe({
    mode: "aivsai", aiProviders: [provider],
    aiPlayers: [{ engine: "choice", prefer: "first" }, { engine: "choice", prefer: "first" }],
  });
  const subscriberError = new Error("Subscriber");
  game.subscribe(() => { throw subscriberError; });
  expect(() => game.dispose()).not.toThrow();
  expect(reported.mock.calls).toEqual([[subscriberError], [cleanupError]]);
  expect(first).toHaveBeenCalledOnce();
  expect(second).toHaveBeenCalledOnce();
  expect(game.snapshot.phase).toBe("disposed");
  game.dispose();
  expect(reported).toHaveBeenCalledTimes(2);
  expect(await game.step()).toEqual({ status: "rejected", reason: "disposed" });
});

test("a failed construction throws its own error and reports cleanup failures", () => {
  const custom = createProvider("choice");
  const cleanupError = new Error("Cleanup");
  let calls = 0;
  const provider = { ...custom.provider, create: (): AIStrategy => {
    if (++calls === 2) throw new Error("Factory failed");
    return { calculateMove: async () => 0, dispose: () => { throw cleanupError; } };
  } };
  expect(() => new TicTacToe({
    mode: "aivsai", aiProviders: [provider],
    aiPlayers: [{ engine: "choice", prefer: "first" }, { engine: "choice", prefer: "first" }],
  })).toThrow("Factory failed");
  expect(reported).toHaveBeenCalledExactlyOnceWith(cleanupError);
});

test("reportUncaught rethrows the error in a microtask instead of throwing to its caller", async () => {
  const actual = await vi.importActual<{ reportUncaught: (error: unknown) => void }>("@/sessions/reportUncaught");
  const queued: (() => void)[] = [];
  const spy = vi.spyOn(globalThis, "queueMicrotask").mockImplementation((task) => { queued.push(task); });
  const error = new Error("Reported");
  try {
    expect(() => actual.reportUncaught(error)).not.toThrow();
  } finally {
    spy.mockRestore();
  }
  expect(queued).toHaveLength(1);
  expect(() => queued.forEach((task) => task())).toThrow(error);
});

import type { AIConfig, AIProvider } from "@/index";

import { expect, test, vi } from "vitest";

import { ALPHA_BETA_CONFIG } from "@/ai/engines/alphabeta/config";
import { TicTacToe } from "@/index";

import { createProvider } from "./providers.helpers";

const FULL_SEARCH = { maxDepth: 9, mistakeRate: 0 } as const;

/** A provider with a custom difficulty that records the options its validation receives. */
function createTunedProvider() {
  const base = createProvider("tuned").provider;
  const validateOptions = vi.fn((options: unknown) => (typeof options === "object" && options !== null ? options : {}));
  const provider: AIProvider<"tuned", object, { difficulty?: string; custom?: object }> = {
    id: "tuned",
    version: "1.0.0",
    supportedVariants: ["classic-3x3"],
    difficulties: ["normal"],
    defaultDifficulty: "normal",
    customParameters: { "classic-3x3": { depth: { type: "integer", min: 1, max: 5, default: 3 } } },
    validateOptions,
    create: () => base.create({ prefer: "first" }),
  };
  return { provider, validateOptions };
}

/** Builds a singleplayer game from untyped AI options, as a JavaScript caller would. */
function build(ai: unknown, aiProviders: readonly AIProvider[] = []) {
  return () => Reflect.construct(TicTacToe, [{ mode: "singleplayer", ai, aiProviders }]);
}

test("alpha-beta publishes custom parameters for classic-3x3 with normal defaults", () => {
  const alphaBeta = TicTacToe.getCapabilities().aiEngines.find(({ id }) => id === "alphabeta");
  expect(alphaBeta?.customParameters).toEqual({
    maxDepth: { type: "integer", min: 1, max: 9, default: ALPHA_BETA_CONFIG.normal.maxDepth },
    mistakeRate: { type: "number", min: 0, max: 1, default: ALPHA_BETA_CONFIG.normal.mistakeRate },
  });
  expect(alphaBeta?.difficulties).not.toContain("custom");
});

test("full-search custom players always draw, including after restart", async () => {
  const player: AIConfig = { difficulty: "custom", custom: FULL_SEARCH };
  const game = new TicTacToe({ mode: "aivsai", aiPlayers: [{ ...player, seed: 1 }, { ...player, seed: 2 }] });
  expect(await game.run()).toEqual({ status: "success", value: { status: "draw", reason: "position" } });
  await game.restart();
  expect(await game.run()).toEqual({ status: "success", value: { status: "draw", reason: "position" } });
  game.dispose();
});

test("the catalog fills defaults and passes frozen custom values to the provider", () => {
  const { provider, validateOptions } = createTunedProvider();
  for (const [custom, depth] of [[{}, 3], [{ depth: 5 }, 5], [{ depth: undefined }, 3]] as const) {
    new TicTacToe({
      mode: "singleplayer", aiProviders: [provider], ai: { engine: "tuned", difficulty: "custom", custom },
    }).dispose();
    const received: unknown = validateOptions.mock.lastCall?.[0];
    expect(received).toEqual({ difficulty: "custom", custom: { depth } });
    if (typeof received !== "object" || received === null || !("custom" in received)) throw new Error("Expected custom");
    expect(Object.isFrozen(received.custom)).toBe(true);
  }
});

test("inherited properties of the custom object never replace a parameter default", () => {
  const { provider, validateOptions } = createTunedProvider();
  const named = {
    ...provider,
    customParameters: { "classic-3x3": { constructor: { type: "integer", min: 1, max: 5, default: 3 } } },
  } as const;
  for (const [custom, value] of [[{}, 3], [{ constructor: 4 }, 4]] as const) {
    new TicTacToe({
      mode: "singleplayer", aiProviders: [named], ai: { engine: "tuned", difficulty: "custom", custom },
    }).dispose();
    expect(validateOptions.mock.lastCall?.[0]).toEqual({ difficulty: "custom", custom: { constructor: value } });
  }
});

test("an engine with custom parameters reserves the custom option for the custom difficulty", () => {
  const { provider } = createTunedProvider();
  expect(build({ engine: "tuned", custom: { depth: 2 } }, [provider])).toThrow("requires difficulty: custom");
  expect(build({ engine: "tuned", difficulty: "normal", custom: { depth: 2 } }, [provider]))
    .toThrow("requires difficulty: custom");
  expect(build({ engine: "tuned", difficulty: "normal", custom: undefined }, [provider])).not.toThrow();
});

test("invalid custom configurations are rejected before any engine is created", () => {
  for (const [ai, error] of [
    [{ difficulty: "custom" }, TypeError],
    [{ difficulty: "custom", custom: null }, TypeError],
    [{ difficulty: "custom", custom: [] }, TypeError],
    [{ difficulty: "custom", custom: { budget: 20 } }, TypeError],
    [{ difficulty: "custom", custom: { maxDepth: "3" } }, TypeError],
    [{ difficulty: "custom", custom: { maxDepth: 2.5 } }, TypeError],
    [{ difficulty: "custom", custom: { mistakeRate: Number.NaN } }, TypeError],
    [{ difficulty: "custom", custom: { maxDepth: 0 } }, RangeError],
    [{ difficulty: "custom", custom: { maxDepth: 10 } }, RangeError],
    [{ difficulty: "custom", custom: { mistakeRate: -0.1 } }, RangeError],
    [{ difficulty: "custom", custom: { mistakeRate: 1.5 } }, RangeError],
    [{ difficulty: "hard", custom: { maxDepth: 3 } }, TypeError],
    [{ custom: { maxDepth: 3 } }, TypeError],
    [{ engine: "random", difficulty: "custom", custom: {} }, TypeError],
    [{ engine: "random", custom: {} }, TypeError],
  ] as const) {
    expect(build(ai)).toThrow(error);
  }
});

test("the custom difficulty requires custom parameters for the variant", () => {
  const plain = createProvider("plain").provider;
  expect(build({ engine: "plain", difficulty: "custom", prefer: "first" }, [plain]))
    .toThrow("Unsupported difficulty for AI engine plain");
});

test("providers cannot list custom among their difficulties", () => {
  const provider = { ...createProvider("named").provider, difficulties: ["custom"], defaultDifficulty: "custom" };
  expect(() => TicTacToe.getCapabilities({ aiProviders: [provider] })).toThrow("custom is reserved");
});

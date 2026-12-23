import type { AIEngineCapabilities, AIProvider } from "@/index";

import { expect, expectTypeOf, test } from "vitest";

import { ProviderCatalog } from "@/facade/catalog/ProviderCatalog";
import { TicTacToe } from "@/index";
import { classic3x3Strategy } from "@/strategies/variants/classic3x3";

import { createProvider } from "./providers.helpers";

const DEPTH = { type: "integer", min: 1, max: 9, default: 2 } as const;
const RATE = { type: "number", min: 0, max: 1, default: 0.15 } as const;

/** A copy of the test provider with extra or replaced metadata fields. */
function withMetadata(metadata: Record<string, unknown>): AIProvider {
  return { ...createProvider("tuned").provider, ...metadata };
}

function engine(provider: AIProvider, id = provider.id): AIEngineCapabilities | undefined {
  return TicTacToe.getCapabilities({ aiProviders: [provider] }).aiEngines.find((entry) => entry.id === id);
}

test("built-in engines accept a seed; alpha-beta and MCTS have a custom difficulty", () => {
  const { aiEngines } = TicTacToe.getCapabilities();
  expectTypeOf(aiEngines).toEqualTypeOf<readonly AIEngineCapabilities[]>();
  expect(aiEngines.map(({ id, acceptsSeed, customParameters }) => ({ id, acceptsSeed, custom: customParameters !== null })))
    .toEqual([
      { id: "alphabeta", acceptsSeed: true, custom: true },
      { id: "mcts", acceptsSeed: true, custom: true },
      { id: "random", acceptsSeed: true, custom: false },
    ]);
});

test("a provider without option metadata reports no seed and no custom difficulty", () => {
  expect(engine(createProvider("plain").provider)).toMatchObject({ acceptsSeed: false, customParameters: null });
});

test("engines name their algorithm and implementation language; a provider may omit both", () => {
  expect(TicTacToe.getCapabilities().aiEngines.map(({ id, algorithm, implementation }) => [id, algorithm, implementation]))
    .toEqual([
      ["alphabeta", "alphabeta", "typescript"], ["mcts", "mcts", "typescript"], ["random", "random", "typescript"],
    ]);
  expect(engine(createProvider("plain").provider)).toMatchObject({ algorithm: null, implementation: null });
  expect(engine(withMetadata({ algorithm: "alphabeta", implementation: "rust" })))
    .toMatchObject({ algorithm: "alphabeta", implementation: "rust" });
});

test("custom parameters are resolved for the queried variant, copied and frozen", () => {
  // A mutable copy: the catalog must not observe changes made after construction.
  const parameters = { maxDepth: { type: "integer", min: 1, max: 9, default: 2 }, mistakeRate: { ...RATE } };
  const provider = withMetadata({ acceptsSeed: true, customParameters: { "classic-3x3": parameters } });
  const catalog = new ProviderCatalog("classic-3x3", [provider]);
  parameters.maxDepth.max = 3;

  const resolved = catalog.capabilities().aiEngines.find(({ id }) => id === "tuned");
  expect(resolved).toMatchObject({ acceptsSeed: true, customParameters: { maxDepth: DEPTH, mistakeRate: RATE } });
  const custom = resolved?.customParameters;
  if (!custom) throw new Error("Expected custom parameters");
  for (const value of [custom, ...Object.values(custom)]) expect(Object.isFrozen(value)).toBe(true);
});

test("a supported variant without an entry has no custom difficulty", () => {
  const descriptor = Object.freeze({ ...classic3x3Strategy.descriptor, id: "test-other-3x3" });
  const rules = Object.freeze({ ...classic3x3Strategy, descriptor });
  const provider = withMetadata({
    supportedVariants: ["classic-3x3", descriptor.id],
    customParameters: { "classic-3x3": { maxDepth: DEPTH } },
  });
  const catalog = new ProviderCatalog(descriptor.id, [provider], new Map([[descriptor.id, rules]]), []);
  expect(catalog.capabilities().aiEngines).toEqual([expect.objectContaining({ id: "tuned", customParameters: null })]);
});

test("malformed option metadata is rejected when the catalog is built, naming the field", () => {
  const spec = (override: Record<string, unknown>) =>
    ({ customParameters: { "classic-3x3": { maxDepth: { ...DEPTH, ...override } } } });
  const depth = "customParameters.classic-3x3.maxDepth";
  for (const [metadata, detail] of [
    [{ acceptsSeed: "yes" }, "acceptsSeed must be a boolean when present."],
    [{ algorithm: "" }, "algorithm must be a nonempty string when present."],
    [{ implementation: 1 }, "implementation must be a nonempty string when present."],
    [{ customParameters: [] }, "customParameters must be an object."],
    [{ customParameters: { "classic-3x3": {} } }, "customParameters.classic-3x3 must list at least one parameter."],
    [{ customParameters: { "classic-3x3": [] } }, "customParameters.classic-3x3 must list at least one parameter."],
    [{ customParameters: { gomoku: { maxDepth: DEPTH } } }, "customParameters names unsupported variant gomoku."],
    [{ customParameters: { "classic-3x3": { maxDepth: null } } }, depth + " must be an object."],
    [spec({ type: "float" }), depth + ".type must be integer or number."],
    [spec({ min: "1" }), depth + " needs finite min, max and default."],
    [spec({ max: Infinity }), depth + " needs finite min, max and default."],
    [spec({ default: Number.NaN }), depth + " needs finite min, max and default."],
    [spec({ default: 2.5 }), depth + " needs integer bounds and default."],
    [spec({ min: 0.5 }), depth + " needs integer bounds and default."],
    [spec({ default: 10 }), depth + ".default must lie within min and max."],
    [spec({ min: 5, max: 4, default: 4 }), depth + ".default must lie within min and max."],
  ] as const) {
    expect(() => TicTacToe.getCapabilities({ aiProviders: [withMetadata(metadata)] }))
      .toThrow(new TypeError("Invalid AI provider metadata in aiProviders[0] (tuned): " + detail));
  }
});

test("constructors validate option metadata of registered providers", () => {
  const provider = withMetadata({ customParameters: { "classic-3x3": { maxDepth: { ...DEPTH, default: 0 } } } });
  expect(() => new TicTacToe({ mode: "pvp", aiProviders: [provider] })).toThrow("Invalid AI provider metadata");
});

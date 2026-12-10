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

test("built-in engines accept a seed; only alpha-beta has a custom difficulty", () => {
  const { aiEngines } = TicTacToe.getCapabilities();
  expectTypeOf(aiEngines).toEqualTypeOf<readonly AIEngineCapabilities[]>();
  expect(aiEngines.map(({ id, acceptsSeed, customParameters }) => ({ id, acceptsSeed, custom: customParameters !== null })))
    .toEqual([
      { id: "alphabeta", acceptsSeed: true, custom: true },
      { id: "random", acceptsSeed: true, custom: false },
    ]);
});

test("a provider without option metadata reports no seed and no custom difficulty", () => {
  expect(engine(createProvider("plain").provider)).toMatchObject({ acceptsSeed: false, customParameters: null });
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

test("malformed option metadata is rejected when the catalog is built", () => {
  const spec = (override: Record<string, unknown>) =>
    ({ customParameters: { "classic-3x3": { maxDepth: { ...DEPTH, ...override } } } });
  for (const metadata of [
    { acceptsSeed: "yes" },
    { customParameters: [] },
    { customParameters: { "classic-3x3": {} } },
    { customParameters: { "classic-3x3": [] } },
    { customParameters: { gomoku: { maxDepth: DEPTH } } },
    { customParameters: { "classic-3x3": { maxDepth: null } } },
    spec({ type: "float" }),
    spec({ min: "1" }),
    spec({ max: Infinity }),
    spec({ default: Number.NaN }),
    spec({ default: 2.5 }),
    spec({ min: 0.5 }),
    spec({ default: 10 }),
    spec({ min: 5, max: 4, default: 4 }),
  ]) {
    expect(() => TicTacToe.getCapabilities({ aiProviders: [withMetadata(metadata)] }))
      .toThrow("Invalid AI provider metadata");
  }
});

test("constructors validate option metadata of registered providers", () => {
  const provider = withMetadata({ customParameters: { "classic-3x3": { maxDepth: { ...DEPTH, default: 0 } } } });
  expect(() => new TicTacToe({ mode: "pvp", aiProviders: [provider] })).toThrow("Invalid AI provider metadata");
});

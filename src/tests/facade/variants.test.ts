import type { SelectableVariant, VariantId } from "@/index";

import { expect, expectTypeOf, test } from "vitest";

import { listVariants } from "@/facade/catalog/listVariants";
import { SESSION_MODES, TicTacToe, VARIANT_IDS } from "@/index";
import { classic3x3Strategy } from "@/strategies/variants/classic3x3";

import { createProvider } from "./providers.helpers";

/** An isolated rule catalog with classic 3x3 and a variant no built-in engine supports. */
function createCatalog() {
  const descriptor = Object.freeze({ ...classic3x3Strategy.descriptor, id: "test-pvp-only-3x3" });
  const rules = Object.freeze({ ...classic3x3Strategy, descriptor });
  const catalog = new Map([["classic-3x3", classic3x3Strategy], [descriptor.id, rules]]);
  return { descriptor, catalog };
}

test("every mode lists the implemented variants as the same frozen descriptors as capabilities", () => {
  const capabilities = TicTacToe.getCapabilities();
  for (const mode of [undefined, ...SESSION_MODES]) {
    const variants = TicTacToe.getVariants(mode === undefined ? {} : { mode });
    expect(variants.map(({ id }) => id)).toEqual([...VARIANT_IDS]);
    expect(variants[0]).toBe(capabilities.variant);
    expect(Object.isFrozen(variants)).toBe(true);
  }
  expect(TicTacToe.getVariants()).toEqual(TicTacToe.getVariants({ mode: "pvp" }));
});

test("a selected variant reaches capabilities and the constructor without a guard", () => {
  const [variant] = TicTacToe.getVariants({ mode: "singleplayer" });
  if (variant === undefined) throw new Error("Expected a variant");
  expectTypeOf(variant).toEqualTypeOf<SelectableVariant>();
  expectTypeOf(variant.id).toEqualTypeOf<VariantId>();
  expect(TicTacToe.getCapabilities({ variant: variant.id }).modes).toContain("singleplayer");
  const game = new TicTacToe({ mode: "singleplayer", variant: variant.id });
  expect(game.snapshot.variant).toBe(variant);
  game.dispose();
});

test("AI modes list only variants with a compatible engine, including registered providers", () => {
  const { descriptor, catalog } = createCatalog();
  expect(listVariants(undefined, [], catalog)).toEqual([classic3x3Strategy.descriptor, descriptor]);
  expect(listVariants("pvp", [], catalog)).toEqual([classic3x3Strategy.descriptor, descriptor]);
  expect(listVariants("singleplayer", [], catalog)).toEqual([classic3x3Strategy.descriptor]);
  expect(listVariants("aivsai", [], catalog)).toEqual([classic3x3Strategy.descriptor]);

  const supporting = { ...createProvider("choice").provider, supportedVariants: [descriptor.id] };
  for (const mode of ["singleplayer", "aivsai"] as const) {
    const variants = listVariants(mode, [supporting], catalog);
    expect(variants).toEqual([classic3x3Strategy.descriptor, descriptor]);
    expect(Object.isFrozen(variants)).toBe(true);
  }
});

test("variant discovery validates query options and provider metadata, even for pvp", () => {
  for (const options of [null, [], { mode: 1 }, { mode: "solo" }, { variant: "classic-3x3" },
    { aiProviders: {} }, { ignored: true }]) {
    expect(() => Reflect.apply(TicTacToe.getVariants, TicTacToe, [options])).toThrow();
  }
  expect(() => Reflect.apply(TicTacToe.getVariants, TicTacToe, [{ mode: "solo" }])).toThrow(RangeError);
  expect(() => Reflect.apply(TicTacToe.getVariants, TicTacToe, [{ mode: 1 }])).toThrow(TypeError);

  const invalid = { ...createProvider("choice").provider, version: "" };
  expect(() => TicTacToe.getVariants({ mode: "pvp", aiProviders: [invalid] })).toThrow("Invalid AI provider metadata");
  const duplicate = createProvider("alphabeta").provider;
  expect(() => TicTacToe.getVariants({ aiProviders: [duplicate] })).toThrow("Duplicate AI provider");
});

test("variant discovery never validates player options or creates engines", () => {
  const custom = createProvider("choice");
  expect(TicTacToe.getVariants({ mode: "aivsai", aiProviders: [custom.provider] })).toHaveLength(VARIANT_IDS.length);
  expect(custom.validateOptions).not.toHaveBeenCalled();
  expect(custom.create).not.toHaveBeenCalled();
});

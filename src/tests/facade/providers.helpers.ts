import type { AIInput, AIProvider, AIStrategy } from "@/index";

import { type Mock, vi } from "vitest";

type ChoiceOptions = { readonly prefer: "first" | "last" };

/** A test provider with its recorded inputs and spied hooks. */
export interface TestProvider<Id extends string> {
  readonly provider: AIProvider<Id, ChoiceOptions>;
  readonly create: Mock<(options: ChoiceOptions) => AIStrategy>;
  readonly validateOptions: Mock<(options: unknown) => ChoiceOptions>;
  readonly inputs: AIInput[];
  readonly signals: AbortSignal[];
  readonly cleanups: Mock<() => void>[];
}

export function createProvider<Id extends string>(id: Id): TestProvider<Id> {
  const inputs: AIInput[] = [];
  const signals: AbortSignal[] = [];
  const cleanups: Mock<() => void>[] = [];
  const validateOptions = vi.fn((options: unknown): ChoiceOptions => {
    if (typeof options !== "object" || options === null || !("prefer" in options) ||
        (options.prefer !== "first" && options.prefer !== "last") ||
        Object.keys(options).some((key) => key !== "prefer")) {
      throw new TypeError("Expected prefer: first or last.");
    }
    return Object.freeze({ prefer: options.prefer });
  });
  const create = vi.fn((options: ChoiceOptions): AIStrategy => {
    const dispose = vi.fn<() => void>();
    cleanups.push(dispose);
    return {
      async calculateMove(input, { signal }) {
        inputs.push(input);
        signals.push(signal);
        const moves = input.rules.getLegalMoves(input.board, input.aiSymbol, input.lastMove);
        const move = options.prefer === "first" ? moves[0] : moves[moves.length - 1];
        if (move === undefined) throw new Error("No legal moves.");
        return move;
      },
      dispose,
    };
  });
  const provider: AIProvider<Id, ChoiceOptions> = {
    id, version: "1.0.0", supportedVariants: ["classic-3x3"],
    difficulties: [], defaultDifficulty: null, validateOptions, create,
  };
  return { provider, create, validateOptions, inputs, signals, cleanups };
}

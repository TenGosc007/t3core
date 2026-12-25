import { describe, expect, it } from "vitest";

import { implementationTable } from "./results.mjs";

const result = (group, implementation, median) =>
  ({ unit: "ms", stats: { median }, comparison: { group, label: group, implementation } });

describe("implementationTable", () => {
  it("puts both implementations of a scenario in one row and states the ratio", () => {
    const table = implementationTable([
      result("search", "typescript", 4), result("search", "rust", 0.5),
      result("start", "rust", 9), result("start", "typescript", 3),
      result("move", "typescript", 1), result("move", "rust", 1.05),
    ]);
    expect(table.split("\n").slice(2)).toEqual([
      "| search | 4.00 ms | 500.00 µs | 8.0× faster |",
      "| start | 3.00 ms | 9.00 ms | 3.0× slower |",
      "| move | 1.00 ms | 1.05 ms | 1.1× slower (noise) |",
    ]);
  });

  it("omits scenarios without a counterpart and returns null when none are left", () => {
    expect(implementationTable([result("search", "rust", 1)])).toBeNull();
    expect(implementationTable([{ unit: "ms", stats: { median: 1 } }])).toBeNull();
  });
});

import { describe, expect, it } from "vitest";

import { comparisonTable, implementationTable } from "./results.mjs";

const result = (group, implementation, median) =>
  ({ unit: "ms", stats: { median }, comparison: { group, label: group, implementation } });

describe("comparisonTable", () => {
  const compare = (before, after, stats = {}) => {
    const scenario = (rounds, median) =>
      ({ id: "create", label: "create", unit: "ms", stats: { median }, rounds: rounds.map((value) => ({ median: value })) });
    const table = comparisonTable(
      [scenario(before, stats.before ?? before[1])], [scenario(after, stats.after ?? after[1])], { labels: ["old", "new"] },
    );
    return table.split("\n")[2].split(" | ")[3].replace(" |", "");
  };

  it("marks a large change as noise when the rounds of both versions overlap", () => {
    expect(compare([3, 3, 4], [3, 4, 4])).toBe("+33.3% (noise)");
    expect(compare([3, 4, 4], [3, 3, 4])).toBe("-25.0% (noise)");
  });

  it("reports a change when every round of one version is slower or faster", () => {
    expect(compare([3, 3, 3.1], [3.9, 4, 4])).toBe("+33.3%");
    expect(compare([3.9, 4, 4], [3, 3, 3.1])).toBe("-25.0%");
    expect(compare([3], [4], { before: 3, after: 4 })).toBe("+33.3%");
  });

  it("marks a change under 10% as noise and never a change from zero", () => {
    expect(compare([3, 3, 3], [3.1, 3.1, 3.1])).toBe("+3.3% (noise)");
    expect(compare([0, 0, 0], [1, 1, 1])).not.toContain("noise");
  });
});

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

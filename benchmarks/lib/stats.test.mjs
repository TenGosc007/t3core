import { describe, expect, it } from "vitest";

import { summarize } from "./stats.mjs";

describe("summarize", () => {
  it("reports nearest-rank percentiles, the maximum and the mean", () => {
    const stats = summarize(Array.from({ length: 100 }, (_, i) => 100 - i));
    expect(stats).toMatchObject({ samples: 100, median: 50, p75: 75, p99: 99, max: 100, mean: 50.5 });
  });

  it("has no margin of error for a single sample or zero values", () => {
    expect(summarize([3]).marginOfError).toBe(0);
    expect(summarize([0, 0]).marginOfError).toBe(0);
  });
});

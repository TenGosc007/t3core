// Compares the packed working tree with a published version, as a Markdown
// report for a release: package size and type cost, runtime and memory.
// Usage: node benchmarks/compare.mjs --baseline <version> [--rounds n]
//          [--out file] [--json file]
// Both packages run the same scenarios in fresh processes, alternating in
// every round. Scenarios the baseline does not support show "—".
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { formatChange, formatValue, markdownTable, writeJobSummary } from "../scripts/lib/format.mjs";
import { measurePackageSize, measureTypeCost } from "../scripts/lib/package-metrics.mjs";
import { createTempDirectory } from "../scripts/lib/package.mjs";
import { comparisonTable, describeEnvironment, runSuite } from "./lib/results.mjs";
import { prepareRelease, prepareWorkingTree } from "./lib/targets.mjs";

const { values } = parseArgs({
  options: {
    baseline: { type: "string" },
    json: { type: "string" },
    out: { type: "string" },
    rounds: { type: "string", default: "3" },
  },
});
if (!values.baseline) throw new Error("Usage: node benchmarks/compare.mjs --baseline <version> [options]");
const rounds = Number(values.rounds);
if (!Number.isInteger(rounds) || rounds < 1) throw new Error("--rounds must be a positive integer");

/**
 * Package size and type-cost metrics of an installed target. Type-check time
 * is left out: both targets compile in this process, so the second one
 * benefits from the first one's warm-up; the counts are exact.
 */
async function packageMetrics(target) {
  const typeCounts = measureTypeCost(target.consumerDirectory).filter((metric) => metric.unit === "count");
  return [...await measurePackageSize(target), ...typeCounts];
}

const directory = createTempDirectory("t3core-compare-");
try {
  const baseline = prepareRelease(path.join(directory, "baseline"), values.baseline);
  const current = prepareWorkingTree(path.join(directory, "current"));
  const labels = [baseline.label, current.label];

  const [baselinePackage, currentPackage] = [await packageMetrics(baseline), await packageMetrics(current)];
  const before = new Map(baselinePackage.map((metric) => [metric.id, metric.value]));
  const packageTable = markdownTable(["Metric", ...labels, "Change"], currentPackage.map(({ id, label, value, unit }) => [
    label,
    before.has(id) ? formatValue(before.get(id), unit) : "—",
    formatValue(value, unit),
    formatChange(before.get(id), value),
  ]));

  const library = runSuite("library", [baseline, current], { rounds });
  const memory = runSuite("memory", [baseline, current]);

  const report = [
    `# t3core ${labels[1]} compared with ${labels[0]}`,
    `${describeEnvironment()} · ${rounds} round(s) of runtime benchmarks`,
    `Changes under 10%, or with overlapping rounds, are marked as noise. Scenarios ${labels[0]} does not support show "—".`,
    `## Package size and type cost\n\n${packageTable}`,
    `## Runtime: median\n\n${comparisonTable(library[0], library[1], { labels })}`,
    `## Runtime: p99\n\n${comparisonTable(library[0], library[1], { statistic: "p99", labels })}`,
    `## Memory and leaks: median\n\n${comparisonTable(memory[0], memory[1], { labels })}`,
  ].join("\n\n");
  console.log(`\n${report}`);
  writeJobSummary(report);
  if (values.out) writeFileSync(values.out, `${report}\n`);
  if (values.json) {
    const raw = {
      baseline: { label: labels[0], package: baselinePackage, library: library[0], memory: memory[0] },
      current: { label: labels[1], package: currentPackage, library: library[1], memory: memory[1] },
    };
    writeFileSync(values.json, `${JSON.stringify(raw, null, 2)}\n`);
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
}

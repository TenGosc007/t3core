// Runs a benchmark suite against the packed working tree.
// Usage: node benchmarks/run.mjs <suite> [--rounds n] [--filter text]
//          [--check-budgets] [--json file]
// Every round starts a fresh process; samples of all rounds are combined.
// --check-budgets fails when a scenario exceeds its budget in
// benchmarks/budgets.json: a limit on its median, p99 or maximum, in the
// scenario's unit.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import process from "node:process";
import { parseArgs } from "node:util";

import { formatValue, markdownTable, writeJobSummary } from "../scripts/lib/format.mjs";
import { createTempDirectory } from "../scripts/lib/package.mjs";
import { summarize } from "./lib/stats.mjs";
import { prepareWorkingTree, runWorker } from "./lib/targets.mjs";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    "check-budgets": { type: "boolean", default: false },
    filter: { type: "string", default: "" },
    json: { type: "string" },
    rounds: { type: "string", default: "1" },
  },
});
const [suite] = positionals;
if (!suite) throw new Error("Usage: node benchmarks/run.mjs <suite> [options]");
const rounds = Number(values.rounds);
if (!Number.isInteger(rounds) || rounds < 1) throw new Error("--rounds must be a positive integer");
const { budgets } = JSON.parse(readFileSync(new URL("./budgets.json", import.meta.url), "utf8"));

/** The budget of a scenario as `{ statistic, limit }`, or undefined. */
function budgetOf(id) {
  const budget = budgets[id];
  if (!budget) return undefined;
  const [statistic, limit] = Object.entries(budget)[0];
  return { statistic, limit };
}

/** Combines the samples of every round, keeping the scenario order. */
function combine(roundResults) {
  const combined = new Map();
  for (const results of roundResults) {
    for (const { id, label, unit, samples } of results) {
      const entry = combined.get(id) ?? { id, label, unit, samples: [] };
      entry.samples.push(...samples);
      combined.set(id, entry);
    }
  }
  return [...combined.values()].map((entry) => ({ ...entry, stats: summarize(entry.samples) }));
}

const directory = createTempDirectory("t3core-bench-");
try {
  const target = prepareWorkingTree(directory);
  console.log(`Benchmarking ${suite} on ${target.label}, ${rounds} round(s)`);
  const roundResults = [];
  for (let round = 1; round <= rounds; round++) {
    console.log(`Round ${round}/${rounds}`);
    roundResults.push(runWorker(suite, target, { filter: values.filter }));
  }
  const results = combine(roundResults);

  const failures = [];
  const rows = results.map(({ id, label, unit, stats }) => {
    const budget = budgetOf(id);
    const over = budget !== undefined && stats[budget.statistic] > budget.limit;
    if (over) {
      failures.push(`${label}: ${budget.statistic} ${formatValue(stats[budget.statistic], unit)} ` +
        `exceeds ${formatValue(budget.limit, unit)}`);
    }
    return [
      label,
      formatValue(stats.median, unit),
      formatValue(stats.p75, unit),
      formatValue(stats.p99, unit),
      `±${stats.marginOfError.toFixed(1)}%`,
      stats.samples,
      budget === undefined ? "—" : `${budget.statistic} ≤ ${formatValue(budget.limit, unit)}`,
      budget === undefined ? "" : over ? "over budget" : "ok",
    ];
  });
  const table = markdownTable(
    ["Scenario", "Median", "p75", "p99", "Error", "Samples", "Budget", "Status"],
    rows,
  );
  console.log(`\n${table}`);
  writeJobSummary(`### Benchmarks: ${suite} (${target.label})\n\n${table}`);
  if (values.json) writeFileSync(values.json, `${JSON.stringify({ suite, target: target.label, results }, null, 2)}\n`);

  if (failures.length > 0) {
    console.error(`\n${failures.join("\n")}`);
    if (values["check-budgets"]) process.exitCode = 1;
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
}

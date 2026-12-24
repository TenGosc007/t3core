// Runs a benchmark suite against the packed working tree, and optionally
// compares it with a published version.
// Usage: node benchmarks/run.mjs <suite> [--baseline version] [--rounds n]
//          [--filter text] [--check-budgets] [--json file] [--out file]
// Every round starts a fresh process per package; samples of all rounds are
// combined. --check-budgets fails when a scenario exceeds its budget in
// benchmarks/budgets.json: a limit on its median, p99 or maximum, in the
// scenario's unit. --out writes the tables as a Markdown report.
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { parseArgs } from "node:util";

import { writeJobSummary } from "../scripts/lib/format.mjs";
import { createTempDirectory } from "../scripts/lib/package.mjs";
import { budgetTable, comparisonTable, describeEnvironment, implementationTable, runSuite } from "./lib/results.mjs";
import { prepareRelease, prepareWorkingTree } from "./lib/targets.mjs";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    baseline: { type: "string" },
    "check-budgets": { type: "boolean", default: false },
    filter: { type: "string", default: "" },
    json: { type: "string" },
    out: { type: "string" },
    rounds: { type: "string", default: "1" },
  },
});
const [suite] = positionals;
if (!suite) throw new Error("Usage: node benchmarks/run.mjs <suite> [options]");
const rounds = Number(values.rounds);
if (!Number.isInteger(rounds) || rounds < 1) throw new Error("--rounds must be a positive integer");

const directory = createTempDirectory("t3core-bench-");
try {
  const current = prepareWorkingTree(path.join(directory, "current"));
  const targets = values.baseline
    ? [prepareRelease(path.join(directory, "baseline"), values.baseline), current]
    : [current];
  const results = runSuite(suite, targets, { rounds, filter: values.filter });
  const currentResults = results[results.length - 1];

  const { table, failures } = budgetTable(currentResults);
  const sections = [`## ${current.label}\n\n${table}`];
  const implementations = implementationTable(currentResults);
  if (implementations) sections.unshift(`## Median: TypeScript → Rust\n\n${implementations}`);
  if (values.baseline) {
    const labels = [targets[0].label, current.label];
    sections.push(
      `## Median: ${labels[0]} → ${labels[1]}\n\n${comparisonTable(results[0], currentResults, { labels })}`,
      `## p99: ${labels[0]} → ${labels[1]}\n\n` +
        comparisonTable(results[0], currentResults, { statistic: "p99", labels }),
    );
  }
  const report = `# Benchmarks: ${suite}\n\n${describeEnvironment()} · ${rounds} round(s)\n\n${sections.join("\n\n")}\n`;
  console.log(`\n${report}`);
  writeJobSummary(report);
  if (values.out) writeFileSync(values.out, report);
  if (values.json) {
    const raw = targets.map((target, index) => ({ target: target.label, results: results[index] }));
    writeFileSync(values.json, `${JSON.stringify({ suite, rounds, targets: raw }, null, 2)}\n`);
  }

  if (failures.length > 0) {
    console.error(`\n${failures.join("\n")}`);
    if (values["check-budgets"]) process.exitCode = 1;
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
}

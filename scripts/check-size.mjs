// Measures the packed package as consumers install, bundle and type-check it,
// and fails when a metric exceeds its limit in scripts/package-limits.json.
// `--update` rewrites the limits from the measured values plus a margin;
// commit that change with the reason for the growth.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";

import { formatValue, markdownTable, writeJobSummary } from "./lib/format.mjs";
import { measurePackageSize, measureTypeCost } from "./lib/package-metrics.mjs";
import { createTempDirectory, installPackage, packProject, projectRoot } from "./lib/package.mjs";

const limitsFile = path.join(projectRoot, "scripts/package-limits.json");
// Limits allow 5% growth in size and 10% in type-checking work before a
// deliberate update. Time is never limited: it depends on the machine.
const MARGIN = { bytes: 1.05, count: 1.1 };
// Metrics that may grow without a limit: raw files follow from their compressed sizes.
const UNLIMITED = new Set([
  "dist/index.mjs", "dist/index.js", "dist/rust.mjs", "bundle:TicTacToe", "bundle:isVariantId", "bundle:rustEngines",
  "types:check-time",
]);

const update = process.argv.includes("--update");
const directory = createTempDirectory("t3core-size-");

try {
  const archive = packProject(directory);
  const consumerDirectory = path.join(directory, "consumer");
  installPackage(consumerDirectory, archive);
  const metrics = [
    ...await measurePackageSize({ archive, consumerDirectory }),
    ...measureTypeCost(consumerDirectory),
  ];

  const { limits } = JSON.parse(readFileSync(limitsFile, "utf8"));
  const failures = [];
  const rows = metrics.map(({ id, label, value, unit }) => {
    const limit = limits[id];
    let status = "";
    if (limit !== undefined) {
      status = value <= limit ? "ok" : "over limit";
      if (value > limit) failures.push(`${label}: ${formatValue(value, unit)} exceeds ${formatValue(limit, unit)}`);
    }
    return [label, formatValue(value, unit), limit === undefined ? "—" : formatValue(limit, unit), status];
  });
  const table = markdownTable(["Metric", "Value", "Limit", "Status"], rows);
  console.log(table);
  writeJobSummary(`### Package size and type cost\n\n${table}`);

  if (update) {
    const updated = {};
    for (const { id, value, unit } of metrics) {
      if (UNLIMITED.has(id)) continue;
      updated[id] = Math.ceil((value * MARGIN[unit]) / 10) * 10;
    }
    writeFileSync(limitsFile, `${JSON.stringify({ ...JSON.parse(readFileSync(limitsFile, "utf8")), limits: updated }, null, 2)}\n`);
    console.log(`\nUpdated ${path.relative(projectRoot, limitsFile)}`);
  } else if (failures.length > 0) {
    console.error(`\n${failures.join("\n")}`);
    console.error("If the growth is intended, run `yarn size:check --update` and explain it in the pull request.");
    process.exitCode = 1;
  } else {
    console.log("\nPackage size and type cost OK: every metric is within its limit");
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
}

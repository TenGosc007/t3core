// Runs one benchmark suite against one installed t3core package and prints the
// raw samples as JSON on standard output. The runner starts a fresh process
// for every package and round, so versions never share JIT or heap state.
// Usage: node benchmarks/lib/worker.mjs <suite> <path to dist/index.mjs> [filter]
import process from "node:process";
import { pathToFileURL } from "node:url";

import * as library from "../suites/library.mjs";

const suites = { library };
const [suiteName, entryFile, filter = ""] = process.argv.slice(2);
const suite = suites[suiteName];
if (!suite || !entryFile) throw new Error(`Usage: worker.mjs <${Object.keys(suites).join("|")}> <entry> [filter]`);

const entryUrl = pathToFileURL(entryFile).href;
const t3core = await import(entryUrl);
const results = [];
for (const scenario of suite.createScenarios(t3core, { entryUrl })) {
  if (!scenario.id.includes(filter)) continue;
  process.stderr.write(`  ${scenario.id}\n`);
  results.push({ id: scenario.id, label: scenario.label, samples: await scenario.run() });
}
process.stdout.write(JSON.stringify(results));

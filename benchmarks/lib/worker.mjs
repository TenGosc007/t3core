// Runs one benchmark suite against one installed t3core package and prints the
// raw samples, in the unit of each scenario (ms by default), as JSON on
// standard output. The runner starts a fresh process for every package and
// round, so versions never share JIT or heap state.
// Usage: node benchmarks/lib/worker.mjs <suite> <path to dist/index.mjs> [filter]
import process from "node:process";
import { pathToFileURL } from "node:url";

import { createAIScenarios } from "../suites/ai.mjs";
import { createEngineScenarios } from "../suites/engines.mjs";
import { createLibraryScenarios } from "../suites/library.mjs";
import { createMemoryScenarios } from "../suites/memory.mjs";

const suites = {
  ai: createAIScenarios,
  engines: createEngineScenarios,
  library: createLibraryScenarios,
  memory: createMemoryScenarios,
};
const [suiteName, entryFile, filter = ""] = process.argv.slice(2);
const createScenarios = suites[suiteName];
if (!createScenarios || !entryFile) {
  throw new Error(`Usage: worker.mjs <${Object.keys(suites).join("|")}> <entry> [filter]`);
}

const entryUrl = pathToFileURL(entryFile).href;
const t3core = await import(entryUrl);
const results = [];
for (const scenario of await createScenarios(t3core, { entryUrl })) {
  if (!scenario.id.includes(filter)) continue;
  process.stderr.write(`  ${scenario.id}\n`);
  const samples = await scenario.run();
  // A scenario without samples does not apply to this version, e.g. a
  // position the game never reaches.
  if (samples.length === 0) continue;
  const { id, label, unit = "ms", comparison } = scenario;
  results.push({ id, label, unit, comparison, samples });
}
process.stdout.write(JSON.stringify(results));

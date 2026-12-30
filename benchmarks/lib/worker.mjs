// Runs one benchmark suite against one installed t3core package and prints the
// raw samples, in the unit of each scenario (ms by default), as JSON on
// standard output. The runner starts a fresh process for every package and
// round, so versions never share JIT or heap state.
// A scenario with `nodeOptions` runs in a process of its own with those options.
// Usage: node benchmarks/lib/worker.mjs <suite> <path to dist/index.mjs> [filter] [only]
// `only` runs the single scenario whose ID equals the filter, in this process.
import { spawnSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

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
const [suiteName, entryFile, filter = "", mode] = process.argv.slice(2);
const only = mode === "only";
const createScenarios = suites[suiteName];
if (!createScenarios || !entryFile) {
  throw new Error(`Usage: worker.mjs <${Object.keys(suites).join("|")}> <entry> [filter] [only]`);
}

/** The samples of one scenario, measured in a new process with its Node.js options. */
function sampleInNewProcess({ id, nodeOptions }) {
  const args = [...process.execArgv, ...nodeOptions, fileURLToPath(import.meta.url), suiteName, entryFile, id, "only"];
  const { status, stdout } = spawnSync(process.execPath, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  if (status !== 0) throw new Error(`Benchmark process for ${id} failed`);
  const [result] = JSON.parse(stdout);
  return result?.samples ?? [];
}

const entryUrl = pathToFileURL(entryFile).href;
const t3core = await import(entryUrl);
const results = [];
for (const scenario of await createScenarios(t3core, { entryUrl })) {
  if (only ? scenario.id !== filter : !scenario.id.includes(filter)) continue;
  if (!only) process.stderr.write(`  ${scenario.id}\n`);
  const samples = scenario.nodeOptions && !only ? sampleInNewProcess(scenario) : await scenario.run();
  // A scenario without samples does not apply to this version, e.g. a
  // position the game never reaches.
  if (samples.length === 0) continue;
  const { id, label, unit = "ms", comparison } = scenario;
  results.push({ id, label, unit, comparison, samples });
}
process.stdout.write(JSON.stringify(results));

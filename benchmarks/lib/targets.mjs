// Packages to benchmark: the working tree, packed as npm would publish it.
import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { installPackage, packProject, projectRoot } from "../../scripts/lib/package.mjs";

const workerFile = fileURLToPath(new URL("./worker.mjs", import.meta.url));
// Node.js options a suite needs in its worker process.
const SUITE_NODE_OPTIONS = { memory: ["--expose-gc"] };

/** Short commit of the working tree, marked when it has uncommitted changes. */
function describeWorkingTree() {
  const git = (...args) => execFileSync("git", args, { cwd: projectRoot, encoding: "utf8" }).trim();
  const commit = git("rev-parse", "--short", "HEAD");
  return git("status", "--porcelain").length > 0 ? `${commit} + changes` : commit;
}

/** Packs the working tree and installs it into `directory`. */
export function prepareWorkingTree(directory) {
  const archive = packProject(directory);
  const consumerDirectory = path.join(directory, "consumer");
  const root = installPackage(consumerDirectory, archive);
  return {
    label: describeWorkingTree(),
    archive,
    consumerDirectory,
    entryFile: path.join(root, "dist/index.mjs"),
  };
}

/**
 * Runs a suite against a target in a fresh Node.js process and returns the
 * raw results. Progress goes to the terminal through standard error.
 */
export function runWorker(suite, target, { filter = "" } = {}) {
  const nodeOptions = SUITE_NODE_OPTIONS[suite] ?? [];
  const result = spawnSync(process.execPath, [...nodeOptions, workerFile, suite, target.entryFile, filter], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error(`Benchmark worker for ${target.label} failed`);
  return JSON.parse(result.stdout);
}

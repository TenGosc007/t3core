// Packages to benchmark: the working tree, packed as npm would publish it,
// and published releases from the npm registry.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { installPackage, packProject, projectRoot, run } from "../../scripts/lib/package.mjs";

const workerFile = fileURLToPath(new URL("./worker.mjs", import.meta.url));
// Node.js options a suite needs in its worker process.
const SUITE_NODE_OPTIONS = { memory: ["--expose-gc"] };

/** Short commit of the working tree, marked when it has uncommitted changes. */
function describeWorkingTree() {
  const git = (...args) => execFileSync("git", args, { cwd: projectRoot, encoding: "utf8" }).trim();
  const commit = git("rev-parse", "--short", "HEAD");
  return git("status", "--porcelain").length > 0 ? `${commit} + changes` : commit;
}

/** Installs an archive into a consumer project next to it. */
function install(directory, archive, label) {
  const consumerDirectory = path.join(directory, "consumer");
  const root = installPackage(consumerDirectory, archive);
  return { label, archive, consumerDirectory, entryFile: path.join(root, "dist/index.mjs") };
}

/** Packs the working tree and installs it into `directory`. */
export function prepareWorkingTree(directory) {
  mkdirSync(directory, { recursive: true });
  return install(directory, packProject(directory), describeWorkingTree());
}

/** Downloads a published version's archive from npm and installs it into `directory`. */
export function prepareRelease(directory, version) {
  mkdirSync(directory, { recursive: true });
  run("npm", ["pack", "--loglevel=error", "--pack-destination", directory, `t3core@${version}`], directory);
  const [archive] = readdirSync(directory).filter((filename) => filename.endsWith(".tgz"));
  if (!archive) throw new Error(`npm pack did not download t3core@${version}`);
  return install(directory, path.join(directory, archive), `v${version}`);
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

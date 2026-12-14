// Packs the working tree and installs packages into temporary consumer
// projects, so checks and benchmarks see exactly what npm consumers install.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const projectRoot = fileURLToPath(new URL("../../", import.meta.url));

/** Runs a command and returns its standard output; errors go to the terminal. */
export function run(command, args, cwd) {
  return execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    timeout: 120_000,
  });
}

/** Creates an empty temporary directory with a resolved path. */
export function createTempDirectory(prefix) {
  return realpathSync(mkdtempSync(path.join(tmpdir(), prefix)));
}

/**
 * Packs the working tree into `destination`. Lifecycle scripts stay enabled:
 * prepack builds dist. Returns the absolute path of the archive.
 */
export function packProject(destination) {
  run("npm", ["pack", "--loglevel=error", "--pack-destination", destination], projectRoot);
  const archives = readdirSync(destination).filter((filename) => filename.endsWith(".tgz"));
  if (archives.length !== 1) throw new Error(`npm pack must create one archive, found ${archives.length}`);
  return path.join(destination, archives[0]);
}

/**
 * Installs one package spec (an archive path or a registry spec such as
 * `t3core@2.0.1`) into a new consumer project in `directory`, with its runtime
 * dependencies and without install scripts. Returns the installed package root.
 */
export function installPackage(directory, spec) {
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    path.join(directory, "package.json"),
    JSON.stringify({ name: "t3core-package-consumer", private: true }),
  );
  run("npm", [
    "install", "--ignore-scripts", "--no-package-lock", "--no-audit", "--no-fund",
    "--prefer-offline", "--loglevel=error", spec,
  ], directory);
  return path.join(directory, "node_modules/t3core");
}

import assert from "node:assert/strict";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import ts from "typescript";

import { createTempDirectory, installPackage, packProject, projectRoot, run } from "./lib/package.mjs";

const fixtureRoot = path.join(projectRoot, "scripts/fixtures/package");
const directory = createTempDirectory("t3core-package-");

try {
  // Pack the working tree with lifecycle scripts enabled: prepack must build it.
  const archive = packProject(directory);
  // This consumer uses only the tarball and its runtime dependencies, never src aliases.
  const installedRoot = installPackage(directory, archive);
  const consumerRequire = createRequire(path.join(directory, "package.json"));
  for (const subpath of ["t3core/src/game/Game", "t3core/dist/index.js", "t3core/react", "t3core/legacy"]) {
    assert.throws(() => consumerRequire.resolve(subpath), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
  }
  console.log("Package OK: internal and unimplemented subpaths are not exported");
  for (const entry of ["index", "rust"]) {
    for (const extension of ["js", "mjs", "d.ts", "d.mts"]) {
      const filename = `${entry}.${extension}`;
      assert(existsSync(path.join(installedRoot, "dist", filename)), `Missing dist/${filename} in npm archive`);
    }
  }
  // The ESM declarations re-export the CommonJS ones, so the JSDoc ships once.
  for (const entry of ["index", "rust"]) {
    assert.equal(
      readFileSync(path.join(installedRoot, `dist/${entry}.d.mts`), "utf8").trim(),
      `export * from "./${entry}.js";`,
      `dist/${entry}.d.mts must re-export dist/${entry}.d.ts`,
    );
  }
  // Only applications that import t3core/rust pay for WebAssembly.
  for (const filename of ["index.js", "index.mjs"]) {
    const code = readFileSync(path.join(installedRoot, "dist", filename), "utf8");
    assert.doesNotMatch(code, /WebAssembly/, `dist/${filename} must not contain the Rust engines`);
  }
  assert(!existsSync(path.join(installedRoot, "docs")), "The guides stay in the repository, not in the npm archive");
  const installedPackage = JSON.parse(readFileSync(path.join(installedRoot, "package.json"), "utf8"));
  const llms = readFileSync(path.join(installedRoot, "llms.txt"), "utf8");
  assert.match(llms, /^# t3core\n/, "llms.txt must start with the project name");
  assert(
    llms.includes(`/blob/v${installedPackage.version}/docs/getting-started.md`),
    "llms.txt must link to the documentation of the packaged version",
  );
  console.log("Package OK: one declaration file per entry, no WebAssembly in the main entry, llms.txt for this version, no docs/");
  assert.equal(installedPackage.types, "./dist/index.d.ts");
  assert.equal(installedPackage.license, "ISC");
  assert.equal(
    readFileSync(path.join(installedRoot, "LICENSE"), "utf8"),
    readFileSync(path.join(projectRoot, "LICENSE"), "utf8"),
    "The npm archive must contain the complete project license",
  );
  console.log("Package OK: ISC license included with matching contents");

  for (const format of ["module", "commonjs"]) {
    const consumer = path.join(directory, format);
    mkdirSync(consumer);
    writeFileSync(path.join(consumer, "package.json"), JSON.stringify({ type: format }));
    const source = path.join(consumer, "index.ts");
    copyFileSync(path.join(fixtureRoot, "consumer.ts"), source);
    const sources = [source];
    if (format === "commonjs") {
      const requireSource = path.join(consumer, "require.cts");
      copyFileSync(path.join(fixtureRoot, "require.cts"), requireSource);
      sources.push(requireSource);
    }

    const resolutions = format === "module" ? ["Node16", "NodeNext", "Bundler"] : ["Node16", "NodeNext"];
    for (const resolution of resolutions) {
      const outDir = path.join(consumer, resolution);
      const options = {
        target: ts.ScriptTarget.ES2020,
        module: resolution === "Bundler" ? ts.ModuleKind.ESNext : ts.ModuleKind[resolution],
        moduleResolution: ts.ModuleResolutionKind[resolution],
        strict: true,
        skipLibCheck: false,
        types: [],
        outDir,
        noEmitOnError: true,
      };
      const resolved = ts.resolveModuleName(
        "t3core", source, options, ts.sys, undefined, undefined,
        format === "module" ? ts.ModuleKind.ESNext : ts.ModuleKind.CommonJS,
      ).resolvedModule;
      const expectedTypes = format === "module" ? "index.d.mts" : "index.d.ts";
      assert.equal(resolved?.resolvedFileName, path.join(installedRoot, "dist", expectedTypes));

      const program = ts.createProgram(sources, options);
      const diagnostics = ts.getPreEmitDiagnostics(program);
      assert.equal(diagnostics.length, 0, ts.formatDiagnosticsWithColorAndContext(diagnostics, {
        getCurrentDirectory: () => directory,
        getCanonicalFileName: (filename) => filename,
        getNewLine: () => "\n",
      }));
      assert.equal(program.emit().emitSkipped, false);
      run(process.execPath, [path.join(outDir, "index.js")], consumer);
      if (format === "commonjs") {
        run(process.execPath, [path.join(outDir, "require.cjs")], consumer);
      }
      console.log(`Package OK: ${format}, ${resolution}, ${expectedTypes}`);
    }
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
}

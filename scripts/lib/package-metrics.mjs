// Metrics of an installed t3core package, as its consumers experience them:
// the npm archive, the files in node_modules, the code a bundler adds to an
// application and the work TypeScript does to check code that uses it.
import { build } from "esbuild";
import { Buffer } from "node:buffer";
import { copyFileSync, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import ts from "typescript";

import { projectRoot } from "./package.mjs";

/** Bytes after gzip and brotli at their highest compression levels. */
function compressed(buffer) {
  return {
    gzip: gzipSync(buffer, { level: 9 }).length,
    brotli: brotliCompressSync(buffer, {
      params: { [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY },
    }).length,
  };
}

/** Total size of the files of a directory tree, without nested node_modules. */
function directorySize(directory) {
  let total = 0;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const full = path.join(directory, entry.name);
    total += entry.isDirectory() ? directorySize(full) : statSync(full).size;
  }
  return total;
}

/**
 * Bundles an ES module entry that imports from t3core, as an application
 * bundler would: minified for browsers, with the runtime dependencies.
 */
async function bundle(consumerDirectory, contents) {
  const result = await build({
    stdin: { contents, resolveDir: consumerDirectory, loader: "js" },
    absWorkingDir: consumerDirectory,
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    target: "es2020",
    write: false,
    logLevel: "silent",
  });
  const output = result.outputFiles[0];
  if (!output) throw new Error("esbuild produced no output");
  return Buffer.from(output.contents);
}

/**
 * Measures the archive and the package installed in `consumerDirectory`.
 * Returns metrics with a stable `id`, a readable `label`, a `value` and its
 * `unit`; ids are the keys of the limits file. A published version without
 * `t3core/rust` has no metrics for it.
 */
export async function measurePackageSize({ archive, consumerDirectory }) {
  const installedRoot = path.join(consumerDirectory, "node_modules/t3core");
  const hasRust = existsSync(path.join(installedRoot, "dist/rust.mjs"));
  const metrics = [
    { id: "archive", label: "npm archive (.tgz)", value: statSync(archive).size, unit: "bytes" },
    { id: "unpacked", label: "Installed package files", value: directorySize(installedRoot), unit: "bytes" },
  ];

  for (const filename of ["index.mjs", "index.js", ...(hasRust ? ["rust.mjs"] : [])]) {
    const file = readFileSync(path.join(installedRoot, "dist", filename));
    const { gzip, brotli } = compressed(file);
    metrics.push(
      { id: `dist/${filename}`, label: `dist/${filename}`, value: file.length, unit: "bytes" },
      { id: `dist/${filename}:gzip`, label: `dist/${filename} (gzip)`, value: gzip, unit: "bytes" },
      { id: `dist/${filename}:brotli`, label: `dist/${filename} (brotli)`, value: brotli, unit: "bytes" },
    );
  }
  metrics.push({
    id: "dist/index.d.ts",
    label: "dist/index.d.ts",
    value: statSync(path.join(installedRoot, "dist/index.d.ts")).size,
    unit: "bytes",
  });

  // What an application pays: the facade, and one small helper that shows
  // whether bundlers can drop the rest of the library.
  const imports = [
    { id: "bundle:TicTacToe", name: "TicTacToe", from: "t3core" },
    { id: "bundle:isVariantId", name: "isVariantId", from: "t3core" },
    // The Rust engines alone, with their WebAssembly inlined as base64.
    ...(hasRust ? [{ id: "bundle:rustEngines", name: "rustEngines", from: "t3core/rust" }] : []),
  ];
  for (const { id, name, from } of imports) {
    const code = await bundle(consumerDirectory, `export { ${name} } from "${from}";`);
    const { gzip, brotli } = compressed(code);
    const label = `Bundle of \`import { ${name} }\``;
    metrics.push(
      { id, label: `${label} (minified)`, value: code.length, unit: "bytes" },
      { id: `${id}:gzip`, label: `${label} (gzip)`, value: gzip, unit: "bytes" },
      { id: `${id}:brotli`, label: `${label} (brotli)`, value: brotli, unit: "bytes" },
    );
  }
  return metrics;
}

/**
 * Type-checks the typical consumer in scripts/fixtures/type-cost against the
 * package installed in `consumerDirectory`, with the settings of a bundled
 * application. Instantiation and type counts depend only on the code and the
 * TypeScript version, so they can have limits; check time is informative.
 */
export function measureTypeCost(consumerDirectory) {
  const source = path.join(consumerDirectory, "type-cost.ts");
  copyFileSync(path.join(projectRoot, "scripts/fixtures/type-cost/consumer.ts"), source);
  const options = {
    target: ts.ScriptTarget.ES2020,
    lib: ["lib.es2020.d.ts", "lib.dom.d.ts"],
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    skipLibCheck: true,
    types: [],
    noEmit: true,
  };
  // The first compilation also warms up the compiler; time the second one.
  ts.getPreEmitDiagnostics(ts.createProgram([source], options));
  const started = performance.now();
  const program = ts.createProgram([source], options);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  const checkTime = performance.now() - started;
  if (diagnostics.length > 0) {
    throw new Error(ts.formatDiagnostics(diagnostics, {
      getCurrentDirectory: () => consumerDirectory,
      getCanonicalFileName: (filename) => filename,
      getNewLine: () => "\n",
    }));
  }
  return [
    { id: "types:instantiations", label: "Type instantiations", value: program.getInstantiationCount(), unit: "count" },
    { id: "types:types", label: "Types created", value: program.getTypeCount(), unit: "count" },
    { id: "types:check-time", label: "Type-check time", value: checkTime, unit: "ms" },
  ];
}

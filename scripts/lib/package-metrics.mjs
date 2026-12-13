// Size metrics of an installed t3core package, as its consumers experience
// them: the npm archive, the files in node_modules and the code a bundler
// adds to an application.
import { build } from "esbuild";
import { Buffer } from "node:buffer";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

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
 * `unit`; ids are the keys of the limits file.
 */
export async function measurePackageSize({ archive, consumerDirectory }) {
  const installedRoot = path.join(consumerDirectory, "node_modules/t3core");
  const metrics = [
    { id: "archive", label: "npm archive (.tgz)", value: statSync(archive).size, unit: "bytes" },
    { id: "unpacked", label: "Installed package files", value: directorySize(installedRoot), unit: "bytes" },
  ];

  for (const filename of ["index.mjs", "index.js"]) {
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
    { id: "bundle:TicTacToe", name: "TicTacToe" },
    { id: "bundle:isVariantId", name: "isVariantId" },
  ];
  for (const { id, name } of imports) {
    const code = await bundle(consumerDirectory, `export { ${name} } from "t3core";`);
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

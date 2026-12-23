// Completes the package after tsup has built dist/:
// - the .d.mts file of each entry re-exports its .d.ts file instead of repeating
//   it, so the package ships the declarations and their JSDoc once;
// - llms.txt indexes the documentation of this version for AI tools.
// `yarn build` runs it after tsup exits; tsup's onSuccess hook can run before
// the declaration build finishes.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { renderLlms } from "./llms.mjs";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const dist = path.join(projectRoot, "dist");

// The re-export is only equivalent while both formats declare the same named
// exports; a default export or `export =` would need format-specific files.
for (const entry of ["index", "rust"]) {
  const commonjsTypes = readFileSync(path.join(dist, `${entry}.d.ts`), "utf8");
  assert.equal(
    readFileSync(path.join(dist, `${entry}.d.mts`), "utf8"),
    commonjsTypes,
    `tsup emitted different ESM and CommonJS declarations for ${entry}; keep both files`,
  );
  assert.doesNotMatch(commonjsTypes, /\bexport\s+(?:default\b|=)|\bas\s+default\b/, "Declarations must use named exports only");
  writeFileSync(path.join(dist, `${entry}.d.mts`), `export * from "./${entry}.js";\n`);
}

const { version } = JSON.parse(readFileSync(path.join(projectRoot, "package.json"), "utf8"));
writeFileSync(path.join(projectRoot, "llms.txt"), renderLlms(version));
console.log("Postbuild: ESM declarations re-export the CommonJS ones; wrote llms.txt");

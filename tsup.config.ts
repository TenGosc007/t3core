import type { Options } from "tsup";

import { defineConfig } from "tsup";

import pkg from "./package.json" with { type: "json" };

const external = Object.keys(pkg.dependencies ?? {});

const shared: Options = {
  minify: true,
  // Function names are not preserved: the helper calls that keepNames adds
  // are side effects that stop bundlers from dropping unused code, and the
  // error classes set their name explicitly.
  keepNames: false,
  splitting: false,
  sourcemap: false,
  external,
  format: ["cjs", "esm"],
  // Node.js 18 and evergreen browsers run ES2020 natively; downleveling
  // async/await, spread and optional chaining made the bundles larger and slower.
  target: "es2020",
  dts: true,
  // The builds run in parallel, so neither may empty dist/; `yarn build` does.
  clean: false,
};

// One build per entry keeps each output, with its declarations, in one file.
export default defineConfig([
  { ...shared, entry: ["src/index.ts"] },
  { ...shared, entry: ["src/rust.ts"] },
]);

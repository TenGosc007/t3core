import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";

import * as core from "@/index";
import * as rust from "@/rust";

// Vitest runs from the repository root, next to vitest.config.mts. The source
// is imported instead of dist because release:check runs before the build.
const docsRoot = path.join(process.cwd(), "docs");

function readGuides(): readonly string[] {
  return readdirSync(docsRoot, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".md"))
    .map((file) => readFileSync(path.join(docsRoot, file), "utf8"));
}

// When this fails, document the export in a guide in docs/; do not add an allow-list.
test("every public runtime export is named in at least one guide", () => {
  const guides = readGuides();
  expect(guides.length).toBeGreaterThan(0);
  const missing = [...Object.keys(core), ...Object.keys(rust)].filter((name) => {
    const word = new RegExp("\\b" + name + "\\b");
    return !guides.some((guide) => word.test(guide));
  });
  expect(missing, "Exports missing from docs/: " + missing.join(", ")).toEqual([]);
});

// Renders llms.txt, a Markdown index of the documentation for AI tools
// (https://llmstxt.org). The introduction comes from llms.template.md and the
// sections mirror the documentation index in docs/README.md. Links point to the
// release tag of the package version, so an installed package links to the
// documentation of its own version.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const docsRoot = path.join(projectRoot, "docs");
const REPOSITORY = "https://github.com/TenGosc007/t3core";
const ENTRY = /^- \[([^\]]+)\]\(([^)\s]+)\)(?::\s+(.+))?$/;

/**
 * Returns the llms.txt text for a package version.
 * Throws when docs/README.md has a line the index cannot represent, links to a
 * missing guide, or leaves out a guide in docs/.
 */
export function renderLlms(version) {
  const tag = `v${version}`;
  const sections = [];
  const listed = new Set();
  for (const line of readFileSync(path.join(docsRoot, "README.md"), "utf8").split("\n")) {
    const heading = /^## (.+)$/.exec(line);
    if (heading) {
      sections.push([`## ${heading[1]}`, ""]);
      continue;
    }
    if (!line.startsWith("- ")) continue;
    const entry = ENTRY.exec(line);
    const section = sections.at(-1);
    if (!entry || !section) throw new Error(`docs/README.md: cannot index the line: ${line}`);
    const [, title, link, notes] = entry;
    section.push(`- [${title}](${versionedUrl(link, tag, listed)})${notes ? `: ${notes}` : ""}`);
  }

  const unlisted = readdirSync(docsRoot)
    .filter((file) => file.endsWith(".md") && file !== "README.md" && !listed.has(file));
  if (unlisted.length > 0) {
    throw new Error(`docs/README.md does not list: ${unlisted.join(", ")}`);
  }

  return readFileSync(path.join(projectRoot, "scripts/llms.template.md"), "utf8")
    .replaceAll("{{version}}", version)
    .replace("{{sections}}", sections.map((section) => section.join("\n")).join("\n\n"));
}

function versionedUrl(link, tag, listed) {
  if (link.startsWith(`${REPOSITORY}/blob/main/`)) {
    return link.replace("/blob/main/", `/blob/${tag}/`);
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(link)) return link;
  const [file, anchor] = link.split("#");
  if (!file || file.includes("/") || !existsSync(path.join(docsRoot, file))) {
    throw new Error(`docs/README.md: ${link} is not a guide in docs/`);
  }
  listed.add(file);
  return `${REPOSITORY}/blob/${tag}/docs/${file}${anchor ? `#${anchor}` : ""}`;
}

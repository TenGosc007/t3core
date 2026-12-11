// Checks links in the consumer and contributor documentation:
// - relative links and links to files on the main branch of the repository
//   point to existing files, and heading anchors exist;
// - README.md, which ships in the npm package, links to files outside the
//   package with repository URLs, so the links also work in node_modules;
// - llms.txt can be rendered from the documentation index.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { renderLlms } from "./llms.mjs";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const docsRoot = path.join(projectRoot, "docs");
const REPOSITORY_FILES = "https://github.com/TenGosc007/t3core/blob/main/";
const ROOT_FILES = [
  "README.md", "ARCHITECTURE.md", "CONTRIBUTING.md", "SECURITY.md", "CODE_OF_CONDUCT.md",
  "AGENTS.md", ".github/PUBLISHING.md",
];
const SHIPPED_DOCUMENTS = new Set(["README.md"]);
// Files listed in package.json "files", plus files npm always ships.
const PACKAGE_FILES = new Set(["README.md", "LICENSE", "package.json", "llms.txt"]);

function markdownFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return markdownFiles(full);
    return entry.name.endsWith(".md") ? [full] : [];
  });
}

/** GitHub heading anchors, including -1, -2 suffixes for repeated headings. */
function anchorsOf(file) {
  const anchors = new Set();
  const seen = new Map();
  for (const line of stripCode(readFileSync(file, "utf8")).split("\n")) {
    const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (!heading) continue;
    const base = heading[1].toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, "").replace(/ /g, "-");
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    anchors.add(count === 0 ? base : `${base}-${count}`);
  }
  return anchors;
}

function stripCode(text) {
  return text.replace(/^```[\s\S]*?^```/gm, "").replace(/`[^`\n]*`/g, "");
}

const anchorCache = new Map();
function hasAnchor(file, anchor) {
  if (!anchorCache.has(file)) anchorCache.set(file, anchorsOf(file));
  return anchorCache.get(file).has(decodeURIComponent(anchor));
}

const problems = [];
const files = [
  ...ROOT_FILES.map((file) => path.join(projectRoot, file)).filter((file) => existsSync(file)),
  ...markdownFiles(docsRoot),
];

for (const file of files) {
  const relative = path.relative(projectRoot, file);
  const shipped = SHIPPED_DOCUMENTS.has(relative);
  for (const [, link] of stripCode(readFileSync(file, "utf8")).matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const repositoryFile = link.startsWith(REPOSITORY_FILES);
    // Other http(s), mailto and scheme links are not checked.
    if (!repositoryFile && /^[a-z][a-z0-9+.-]*:/i.test(link)) continue;
    const [target, anchor] = (repositoryFile ? link.slice(REPOSITORY_FILES.length) : link).split("#");
    const base = repositoryFile ? projectRoot : path.dirname(file);
    const resolved = target ? path.resolve(base, target) : file;
    if (!existsSync(resolved)) {
      problems.push(`${relative}: missing target ${link}`);
      continue;
    }
    if (shipped && target && !repositoryFile &&
        !PACKAGE_FILES.has(path.relative(projectRoot, resolved))) {
      problems.push(`${relative}: ${link} is not in the npm package; use ${REPOSITORY_FILES}<path>`);
    }
    if (anchor && resolved.endsWith(".md") && !hasAnchor(resolved, anchor)) {
      problems.push(`${relative}: missing anchor ${link}`);
    }
  }
}

try {
  renderLlms("0.0.0");
} catch (error) {
  problems.push(`llms.txt: ${error instanceof Error ? error.message : String(error)}`);
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  console.error(`Documentation check failed: ${problems.length} problem(s).`);
  process.exit(1);
}
console.log(`Documentation OK: ${files.length} files, links and anchors resolve.`);

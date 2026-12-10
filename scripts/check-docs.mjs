// Checks links in the consumer and contributor documentation:
// - relative links point to existing files, and heading anchors exist;
// - files in docs/, which ship in the npm package, link to files outside docs/
//   with repository URLs, because those files are not in the package.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const docsRoot = path.join(projectRoot, "docs");
const ROOT_FILES = [
  "README.md", "ARCHITECTURE.md", "CONTRIBUTING.md", "SECURITY.md", "CODE_OF_CONDUCT.md",
  "AGENTS.md", ".github/PUBLISHING.md",
];
// Files listed in package.json "files" next to docs/, plus files npm always ships.
const SHIPPED_OUTSIDE_DOCS = new Set(["README.md", "LICENSE", "package.json"]);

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
  const shipped = file.startsWith(docsRoot + path.sep);
  for (const [, link] of stripCode(readFileSync(file, "utf8")).matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(link)) continue; // http(s), mailto and other schemes.
    const [target, anchor] = link.split("#");
    const resolved = target ? path.resolve(path.dirname(file), target) : file;
    if (!existsSync(resolved)) {
      problems.push(`${relative}: missing target ${link}`);
      continue;
    }
    const outsideDocs = !resolved.startsWith(docsRoot + path.sep) && resolved !== docsRoot;
    if (shipped && target && outsideDocs &&
        !SHIPPED_OUTSIDE_DOCS.has(path.relative(projectRoot, resolved))) {
      problems.push(`${relative}: ${link} is not in the npm package; use a repository URL`);
    }
    if (anchor && resolved.endsWith(".md") && !hasAnchor(resolved, anchor)) {
      problems.push(`${relative}: missing anchor ${link}`);
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  console.error(`Documentation check failed: ${problems.length} problem(s).`);
  process.exit(1);
}
console.log(`Documentation OK: ${files.length} files, links and anchors resolve.`);

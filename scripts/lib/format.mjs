// Formatting shared by the package checks and the benchmark reports.
import { appendFileSync } from "node:fs";
import process from "node:process";

/** Formats a metric value for people: bytes as kB (1000 bytes), counts with separators. */
export function formatValue(value, unit) {
  if (unit === "bytes") return Math.abs(value) < 1000 ? `${Math.round(value)} B` : `${(value / 1000).toFixed(1)} kB`;
  if (unit === "ms") return formatDuration(value);
  return value.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

/** Formats milliseconds with a unit suited to the magnitude, from ns to s. */
function formatDuration(ms) {
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  if (ms >= 1) return `${ms.toFixed(2)} ms`;
  if (ms >= 0.001) return `${(ms * 1000).toFixed(2)} µs`;
  return `${(ms * 1_000_000).toFixed(1)} ns`;
}

/** Signed percentage change from `before` to `after`, or "—" without a base value. */
export function formatChange(before, after) {
  if (before === undefined || before === 0) return "—";
  const change = ((after - before) / before) * 100;
  return `${change > 0 ? "+" : ""}${change.toFixed(1)}%`;
}

/** Renders a Markdown table from a header row and body rows of strings. */
export function markdownTable(header, rows) {
  const line = (cells) => `| ${cells.map((cell) => String(cell).replaceAll("|", "\\|")).join(" | ")} |`;
  return [line(header), line(header.map(() => "---")), ...rows.map(line)].join("\n");
}

/** Appends Markdown to the GitHub Actions job summary when it is available. */
export function writeJobSummary(markdown) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, `${markdown}\n\n`);
}

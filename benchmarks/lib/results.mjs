// Combines worker results and renders them as Markdown tables, for one
// package or as a comparison of a baseline release with the working tree.
import { readFileSync } from "node:fs";
import { cpus, platform, release, totalmem } from "node:os";
import process from "node:process";

import { formatChange, formatValue, markdownTable } from "../../scripts/lib/format.mjs";
import { summarize } from "./stats.mjs";
import { runWorker } from "./targets.mjs";

// Changes smaller than this are within the usual run-to-run variation.
const NOISE_PERCENT = 10;

/** Combines the samples of every round, keeping the scenario order and the statistics of each round. */
function combine(roundResults) {
  const combined = new Map();
  for (const results of roundResults) {
    for (const { samples, ...scenario } of results) {
      const { id } = scenario;
      const entry = combined.get(id) ?? { ...scenario, samples: [], rounds: [] };
      entry.samples.push(...samples);
      entry.rounds.push(summarize(samples));
      combined.set(id, entry);
    }
  }
  return [...combined.values()].map((entry) => ({ ...entry, stats: summarize(entry.samples) }));
}

/**
 * Runs a suite for every target, `rounds` times, in alternating order so
 * that warm-up and background load affect the targets alike. Returns the
 * combined results of each target, in the order of `targets`.
 */
export function runSuite(suite, targets, { rounds = 1, filter = "" } = {}) {
  const perTarget = targets.map(() => []);
  for (let round = 0; round < rounds; round++) {
    const order = targets.map((_, index) => index);
    if (round % 2 === 1) order.reverse();
    for (const index of order) {
      const target = targets[index];
      console.log(`${suite}: round ${round + 1}/${rounds}, ${target.label}`);
      perTarget[index].push(runWorker(suite, target, { filter }));
    }
  }
  return perTarget.map(combine);
}

/**
 * Whether a change is within run-to-run variation: under NOISE_PERCENT, or
 * with rounds of one version inside the range of the other. A process can run
 * identical code at one of two speeds, so a few rounds can differ by more.
 */
function isNoise(before, after, statistic) {
  const [old, value] = [before.stats[statistic], after.stats[statistic]];
  if (old === 0) return false;
  if (Math.abs((value - old) / old) * 100 < NOISE_PERCENT) return true;
  const [oldRounds, rounds] = [before, after].map((result) => result.rounds.map((stats) => stats[statistic]));
  return Math.min(...rounds) <= Math.max(...oldRounds) && Math.min(...oldRounds) <= Math.max(...rounds);
}

/**
 * Markdown table comparing a statistic of each scenario between a baseline
 * and the current results. Scenarios the baseline lacks show "—".
 */
export function comparisonTable(baseline, current, { statistic = "median", labels }) {
  const before = new Map(baseline.map((result) => [result.id, result]));
  const rows = current.map((result) => {
    const { id, label, unit, stats } = result;
    const previous = before.get(id);
    const old = previous?.stats[statistic];
    const value = stats[statistic];
    let change = formatChange(old, value);
    if (previous && isNoise(previous, result, statistic)) change += " (noise)";
    if (old === undefined) change = "new";
    return [label, old === undefined ? "—" : formatValue(old, unit), formatValue(value, unit), change];
  });
  return markdownTable(["Scenario", labels[0], labels[1], "Change"], rows);
}

/**
 * Markdown table comparing the TypeScript and Rust engines that ran the same
 * scenario, by median. Returns null when no scenario has both.
 */
export function implementationTable(results) {
  const groups = new Map();
  for (const { comparison, unit, stats } of results) {
    if (!comparison) continue;
    const group = groups.get(comparison.group) ?? { label: comparison.label, unit };
    group[comparison.implementation] = stats;
    groups.set(comparison.group, group);
  }
  const rows = [...groups.values()]
    .filter(({ typescript, rust }) => typescript && rust)
    .map(({ label, unit, typescript, rust }) => [
      label,
      formatValue(typescript.median, unit),
      formatValue(rust.median, unit),
      formatSpeedup(typescript.median, rust.median),
    ]);
  return rows.length === 0 ? null : markdownTable(["Scenario", "TypeScript", "Rust", "Rust is"], rows);
}

/** How many times faster or slower `after` is than `before`. */
function formatSpeedup(before, after) {
  if (before === after) return "equal";
  const ratio = before > after ? before / after : after / before;
  const change = `${ratio.toFixed(1)}× ${before > after ? "faster" : "slower"}`;
  return (ratio - 1) * 100 < NOISE_PERCENT ? `${change} (noise)` : change;
}

const { budgets } = JSON.parse(readFileSync(new URL("../budgets.json", import.meta.url), "utf8"));

/** The budget of a scenario as `{ statistic, limit }`, or undefined. */
function budgetOf(id) {
  const budget = budgets[id];
  if (!budget) return undefined;
  const [statistic, limit] = Object.entries(budget)[0];
  return { statistic, limit };
}

/**
 * Markdown table of every scenario's statistics and budget. Returns the table
 * and a message for each scenario over its budget.
 */
export function budgetTable(results) {
  const failures = [];
  const rows = results.map(({ id, label, unit, stats }) => {
    const budget = budgetOf(id);
    const over = budget !== undefined && stats[budget.statistic] > budget.limit;
    if (over) {
      failures.push(`${label}: ${budget.statistic} ${formatValue(stats[budget.statistic], unit)} ` +
        `exceeds ${formatValue(budget.limit, unit)}`);
    }
    return [
      label,
      formatValue(stats.median, unit),
      formatValue(stats.p75, unit),
      formatValue(stats.p99, unit),
      `±${stats.marginOfError.toFixed(1)}%`,
      stats.samples,
      budget === undefined ? "—" : `${budget.statistic} ≤ ${formatValue(budget.limit, unit)}`,
      budget === undefined ? "" : over ? "over budget" : "ok",
    ];
  });
  const header = ["Scenario", "Median", "p75", "p99", "Error", "Samples", "Budget", "Status"];
  const table = markdownTable(header, rows);
  return { table, failures };
}

/** One line describing the machine and runtime, for report headers. */
export function describeEnvironment() {
  const [cpu] = cpus();
  const memory = `${Math.round(totalmem() / 1024 ** 3)} GB`;
  return [
    `${cpu?.model ?? "unknown CPU"} (${cpus().length} cores), ${memory}`,
    `Node.js ${process.version}`,
    `${platform()} ${release()}`,
    new Date().toISOString().slice(0, 10),
  ].join(" · ");
}

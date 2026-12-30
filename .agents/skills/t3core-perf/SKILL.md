---
name: t3core-perf
description: Measure what t3core costs applications and how fast its AI engines are, check budgets and package limits, and compare with a published release. Use when a change touches sessions, game state, rules, the facade, public types, dependencies, the build or the AI engines; when adding a built-in AI engine, including one compiled to WebAssembly; when asked about performance, bundle or package size, memory or leaks; or when preparing the benchmark report of a release.
---

# Measure performance

Benchmarks run against the packed package through the public API, so they
measure what consumers install. Read
[Performance benchmarks](../../../CONTRIBUTING.md#performance-benchmarks) for
the suites and their options.

## 1. Choose the checks

| Change | Run |
| --- | --- |
| `src/sessions/`, `src/game/`, `src/strategies/`, `src/facade/`, `src/utils/` | `yarn bench:lib`, `yarn bench:memory` |
| Public types or exports in `src/index.ts` | `yarn size:check` |
| Dependencies, `tsup.config.ts`, `package.json` `files` or `exports` | `yarn size:check`, `yarn bench:lib` |
| `src/ai/` | `yarn bench:ai --baseline <release>`, `yarn bench:lib` |
| `rust/`, `src/ai/engines/rust/`, or a TypeScript engine with a Rust version | `yarn bench:engines --rounds 3` |
| Release preparation | The steps in [Publishing to npm](../../../.github/PUBLISHING.md#create-a-stable-release) |

`--filter <text>` limits a suite to scenarios whose ID contains the text, for
example `--filter gomoku-15x15` or `--filter pvp-move`. Compare with the latest
release (`npm view t3core version`) using `--baseline <version>`.

## 2. Read the results

- Timing depends on the machine and its load. Treat changes under 10%, or
  within the error column, as noise. With several rounds, comparisons also
  mark larger changes as noise when the rounds of both versions overlap. Rerun with `--rounds 3` before reporting
  a regression, and say which machine measured it.
- Compare against a baseline measured in the same run (`--baseline`), not
  against numbers from another machine or day.
- The `ai-block` scenarios show how long a UI freezes during an AI reply.
  Alpha-beta is synchronous by design; MCTS yields about every 12 ms, so its
  blocks should stay well under one 16 ms frame.
- Size and type counts are exact. Any growth comes from the change.
- A leak scenario above zero is a defect: find what still references the
  disposed game, callback or handler before changing anything else.

## 3. Act on a regression

1. Find the scenario's code in `benchmarks/suites/` and the library code it
   exercises. Reproduce with `--filter` and `--baseline`.
2. Fix the cause when the cost is not intended.
3. When the cost is intended, for example a feature that needs more code,
   update the limit (`yarn size:check --update`) or the budget in
   `benchmarks/budgets.json` in the same pull request, and state the measured
   growth and its reason in the description.

Never raise a budget or a limit only to make a check pass.

## 4. Add a scenario

Add it to the suite in `benchmarks/suites/` that matches what it measures:
cost to applications (`library`, `memory`), engine speed (`ai`) or Rust next to
TypeScript (`engines`). Use only
exports of `t3core`, and read variants and engines from the measured version
(`VARIANT_IDS`, `TicTacToe.getCapabilities()`), so older releases run what
they support. Keep scenario IDs stable: reports and budgets refer to them.
Give a library scenario a budget only when its result matters to applications
and is stable across machines.

Run `yarn lint`, `yarn fallow:dead-code` and the changed suite, and report the
measured values with the machine.

## 5. Add a built-in AI engine

The suites measure every engine that `getCapabilities()` lists without
`aiProviders`, through [`benchmarks/lib/engines.mjs`](../../../benchmarks/lib/engines.mjs):
a new built-in engine gets reply, blocking and leak scenarios without changes.
First register the engine in [`BUILTIN_PROVIDERS`](../../../src/ai/providers/builtins.ts)
with a `describe` function and give `AIPlayerSummary` its own variant, as the
[`t3core-enumerations`](../t3core-enumerations/SKILL.md) skill describes:
until then, the engine is not offered, and the suites skip it instead of
measuring it.
They pass a seed only when the engine's `acceptsSeed` is true, and measure an
engine without `normal` and `expert` levels at its default difficulty. The
rest needs work, above all for an engine written in another language and
loaded as WebAssembly:

- **Comparisons in one game.** Add pairs with the new engine to `pairs` in
  [`benchmarks/suites/ai.mjs`](../../../benchmarks/suites/ai.mjs); only
  engines with a `normal` level take part.
- **Package size.** `yarn size:check` counts a separate `.wasm` file in the
  archive and the installed files, but the bundle metrics cover only the
  JavaScript esbuild bundles. Add a metric with a limit for the `.wasm` file
  and its compressed size in
  [`scripts/lib/package-metrics.mjs`](../../../scripts/lib/package-metrics.mjs).
  WebAssembly inlined as base64 already shows in the bundle metrics.
- **First reply.** Reply scenarios repeat a reply in one game, so the median
  hides one-time work such as compiling and instantiating a WebAssembly
  module. Add a scenario that times the first reply of a new game, including
  that initialization, and check the module import time.
- **Memory outside the JavaScript heap.** `retainedBytes` in
  [`benchmarks/lib/memory.mjs`](../../../benchmarks/lib/memory.mjs) reads the
  V8 heap, which excludes WebAssembly memory. Also report
  `process.memoryUsage().arrayBuffers` and `external`. A `WeakRef` leak check
  finds JavaScript objects only: add a scenario that creates and disposes many
  games with the engine and checks that WebAssembly memory stops growing,
  which catches memory the engine never frees.
- **Loading in Node.js.** The benchmarks run in Node.js, so the engine must
  load its module there too, for example from a file, not only with `fetch`.
  Library consumers in Node.js need the same.
- **Repeatable positions.** Pass the seed to the engine's own random number
  generator and set `acceptsSeed`, so versions answer the same positions.
- **Budgets.** Decide whether the engine yields to the event loop or runs in
  a worker, and add its `ai-block` scenarios to
  [`benchmarks/budgets.json`](../../../benchmarks/budgets.json) with a limit
  that matches; a synchronous engine, like alpha-beta, gets no budget.
- **Baseline.** The previous release lacks the engine, so its rows show
  "new" in comparisons; compare it with the existing engines in the same run
  instead.

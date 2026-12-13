---
name: t3core-perf
description: Measure what t3core costs applications and how fast its AI engines are, check budgets and package limits, and compare with a published release. Use when a change touches sessions, game state, rules, the facade, public types, dependencies, the build or the AI engines; when asked about performance, bundle or package size, memory or leaks; or when preparing the benchmark report of a release.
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
| Release preparation | The steps in [Publishing to npm](../../../.github/PUBLISHING.md#create-a-stable-release) |

`--filter <text>` limits a suite to scenarios whose ID contains the text, for
example `--filter gomoku-15x15` or `--filter pvp-move`. Compare with the latest
release (`npm view t3core version`) using `--baseline <version>`.

## 2. Read the results

- Timing depends on the machine and its load. Treat changes under 10%, or
  within the error column, as noise. Rerun with `--rounds 3` before reporting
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
cost to applications (`library`, `memory`) or engine speed (`ai`). Use only
exports of `t3core`, and read variants and engines from the measured version
(`VARIANT_IDS`, `TicTacToe.getCapabilities()`), so older releases run what
they support. Keep scenario IDs stable: reports and budgets refer to them.
Give a library scenario a budget only when its result matters to applications
and is stable across machines.

Run `yarn lint`, `yarn fallow:dead-code` and the changed suite, and report the
measured values with the machine.

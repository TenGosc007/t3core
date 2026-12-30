---
name: t3core-docs
description: Write or update t3core documentation for a change, or audit the documentation against the implementation. Use when a change affects consumer-visible behavior, exports, types, defaults, errors or examples; when adding or editing a guide, README section, JSDoc or migration note; or when asked to review the documentation for accuracy or completeness.
---

# Document the library

Documentation is part of the public API: a wrong sentence misleads every
consumer. Every claim must match the code, and every example must run.

## 1. Find every place a change appears

Start from the diff and the [public exports](../../../src/index.ts). For each
change, update all of these that apply in the same change:

| Change | Update |
| --- | --- |
| Public function, method, type or option | JSDoc on the declaration (summary, defaults, `@param`, `@returns`, `@throws`, `@example`); the guide that covers the task; `docs/README.md` when a guide is added |
| Behavior, default, result, refusal reason, event or phase | The guide that describes it, [troubleshooting](../../../docs/troubleshooting.md) when users can hit it as a problem, and tables that list it (phases, refusals, error classes) |
| Incompatible change | The migration guide of the next major: [Migrating to 5.0](../../../docs/v5-migration.md) for 4.x users; [Migrating to 4.0](../../../docs/v4-migration.md) for 3.x users; [Migrating to 3.0](../../../docs/v3-migration.md) for 2.x users; [Migrating to 2.0](../../../docs/v2-migration.md) keeps the 1.x mapping and its prerelease subsections |
| Behavior change in a minor release | The affected guides; the Conventional Commit message carries it into the changelog |
| Module responsibility, dependency or contract | [ARCHITECTURE.md](../../../ARCHITECTURE.md) |
| AI provider contract or metadata | [AI providers](../../../docs/ai-providers.md) |
| Quick start or feature list | [README.md](../../../README.md) |

Search for every statement about the changed behavior before editing, so the
guides do not contradict each other: `grep -rn "<method or term>" README.md docs src/facade/types.ts ARCHITECTURE.md`.
Never edit `CHANGELOG.md`; release tooling generates it from commits.

## 2. Where documentation lives

- **README.md**: features, installation, a quick start and links; about
  100–150 lines. No detailed usage.
- **docs/<task>.md**: task-oriented guides named after what the reader wants to
  do. Each starts with a one-paragraph summary and ends with `## Next steps`.
  `getting-started.md` and `troubleshooting.md` always exist.
- **docs/README.md**: the index, grouped by reader task. Every guide is listed.
- **docs/v5-migration.md**, **docs/v4-migration.md**, **docs/v3-migration.md**, **docs/v2-migration.md**: upgrade steps per major;
  never moved, because published READMEs and release notes link to them.
- **JSDoc** in `src/`: the reference shipped in the type declarations.

The npm package ships `README.md`, `LICENSE` and a generated `llms.txt`, but
not `docs/`. In `README.md`, link to every other file with
`https://github.com/TenGosc007/t3core/blob/main/<path>`, so the links also work
in `node_modules`. Elsewhere, use relative links or the same repository URLs.
Do not move or rename a published document; add a new one instead.

`llms.txt` is an index of the guides for AI tools. The build renders it from
the [template](../../../scripts/llms.template.md) and the sections of
`docs/README.md`, with links to the release tag of the package version. Keep
each index entry in the form `- [Title](guide.md): description`. When a change
affects a rule in the template, update the template in the same change.

## 3. Write

- English, short sentences, present tense. Address the reader as "you".
- State behavior precisely, including exceptions. Before writing "always",
  "every" or "only", check the code paths that could break it: callback
  exceptions, `dispose()`, empty history, the AI opening, AI-vs-AI.
- Name exact identifiers, values and error classes; quote error codes as the
  code defines them.
- Examples import from `t3core`, include every import they use, and run as
  written. Prefer values read from the snapshot (`legalMoves`, `undoTargets`)
  over hard-coded indices that a seeded AI may already occupy.
- Framework examples keep creation and disposal in an owner outside render, and
  never dispose from effect cleanup; see [Use t3core with React](../../../docs/framework-integration.md).

## 4. Verify

1. **Claims.** Check each statement against the implementation. For behavior
   that is hard to read from the code, write a temporary Vitest test in
   `src/tests/` that asserts it, run it, and delete it.
2. **Examples.** Run every new or changed example in a temporary test with the
   imports adapted to `@/index`. For examples that need packages t3core does
   not depend on, such as React, type-check them against the built package in
   a scratch directory outside the repository.
3. **Links.** `yarn docs:check` checks relative links, heading anchors and
   links from `docs/` to files outside the package.
4. **Whitespace.** `git diff --check` and `git diff --cached --check`; check
   new files as described in the [repo-structure skill](../repo-structure/SKILL.md).
5. **Code changes** also need the checks in
   [CONTRIBUTING.md](../../../CONTRIBUTING.md#verify-changes).

## Audit mode

When asked to review the documentation rather than a change, go through the
guides in index order. For each claim, record whether the code confirms it,
and report a table of incorrect, outdated or missing statements with file and
line, the evidence, and the proposed wording. Do not edit files when asked
only for an audit.

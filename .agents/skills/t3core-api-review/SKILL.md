---
name: t3core-api-review
description: Review t3core changes for public API or npm package compatibility. Use when asked to review exports, types, package entry points, or consumer-visible behaviors such as defaults, events, snapshots, and lifecycle.
---

# Review the public API

1. Identify the comparison in the request: PR base, release ref, or local
   edits. For local edits, include staged and unstaged changes and inspect
   relevant untracked files. State what you compared; call out missing evidence.
2. Read the [compatibility checklist](../../../CONTRIBUTING.md#public-api-and-compatibility)
   and [architecture](../../../ARCHITECTURE.md#public-api-and-internal-modules).
   Trace changes from `src/index.ts` and `package.json` to consumers importing
   `t3core`. Do not treat internal exports as public or assume an unchanged
   barrel means unchanged behavior. Check mode-specific types, defaults,
   action outcomes, event payloads and ordering, and snapshot identity where
   the diff touches them.
3. For exports, declarations, dependency, or packaging changes, run
   `yarn package:check` unless verification is out of scope. It builds and
   exercises the installed tarball; a source-level test is not a substitute.
   For behavior changes, run the relevant Vitest suites and check coverage
   of the affected contract. See `src/tests/publicApi.test.ts` and
   `src/tests/contracts/contracts.test.ts` for public contract tests.
4. Lead with findings and file locations. Classify compatibility and give a
   concrete old consumer usage or expectation that would break. Check for
   missing JSDoc, README examples, regression tests, and migration guidance
   as applicable. Report checks as passed, failed, or not run. Do not edit
   files when asked only for a review.

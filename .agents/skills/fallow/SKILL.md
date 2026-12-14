---
name: fallow
description: Use the Fallow version pinned by t3core to investigate code health, changed-code risk, unused code, duplication, import cycles, and architecture findings in this repository.
---

Run Fallow from `node_modules/.bin/fallow` at the repository root. If the binary
is missing, use the `yarn install --frozen-lockfile` setup in
[CONTRIBUTING.md](../../../CONTRIBUTING.md).

Follow the [official skill bundled with the installed Fallow version](../../../node_modules/fallow/skills/fallow/SKILL.md).
For package exports, check [`src/index.ts`](../../../src/index.ts) before
acting on a finding about unused code. Consumers of the published library can
use exports that have no call sites in this repository.

Use `yarn fallow` for the release health check with Vitest coverage. Run other
analyses on demand and keep `release:check` on the existing health command.

CI uploads `fallow health --complexity` to GitHub code scanning, so an alert
there is a function over the cyclomatic, cognitive or CRAP threshold: fix it.
Refactoring targets and hotspots are ranked advice without a threshold; they
appear only in the local report, and acting on one is a design decision that
the [architecture review](../t3core-architecture-review/SKILL.md) can inform.

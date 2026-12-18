---
name: deps-audit
description: Read-only audit of t3core's dependency health — security advisories in the shipped eventemitter3 and in the development tools, outdated coupled groups, GitHub Actions majors, the pinned gitleaks version and the Node.js version in .nvmrc. Use when asked to audit dependencies, check for vulnerabilities or Dependabot alerts, or decide what to upgrade next. Produces a report; changes nothing.
---

# Audit dependencies

This skill only reads and reports. To change versions, use the
[`deps-upgrade`](../deps-upgrade/SKILL.md) skill with the report as input. Do
not edit `package.json`, `yarn.lock`, `.nvmrc` or workflows, and do not run
`yarn upgrade`, `yarn add` or `yarn install`.

t3core uses Yarn Classic (`packageManager` in `package.json`). It has no
workspaces and no `resolutions`. Use the Node.js version in `.nvmrc`.

[`.github/dependabot.yml`](../../../.github/dependabot.yml) opens monthly pull
requests for npm and GitHub Actions. It groups minor and patch npm updates
into `runtime`, `typescript`, `vitest`, `build` and a catch-all `dev-tools`,
so the Fallow, Git, release and ESLint packages share one pull request. It
opens each major as its own pull request, which can split a coupled group. It ignores majors of `fallow` and
`fallow-rs/fallow`, and does not cover the gitleaks version in
`secret-scan.yml` or `.nvmrc`. The audit covers all of them.

## 1. Security

```bash
yarn audit --groups dependencies   # what consumers install
yarn audit                         # everything, development tools included
```

- `yarn audit` exits with a bitmask of the severities found (1 info, 2 low,
  4 moderate, 8 high, 16 critical). A non-zero exit is a result, not a failure
  of the audit. There is no `yarn npm audit` in Yarn Classic.
- For each advisory, find who pulls the package in with `yarn why <package>`.
  Classify it as **shipped** when it is `eventemitter3`, the only entry in
  `dependencies`, or anything under it: it is installed with t3core and affects
  consumers. Everything else is **dev-only**: it affects contributors, CI and
  the release, not consumers.
- GitHub alerts, when `gh` is authenticated:
  `gh api repos/{owner}/{repo}/dependabot/alerts --paginate -q '.[] | select(.state=="open") | [.security_advisory.severity, .dependency.package.name, .dependency.manifest_path, .security_vulnerability.first_patched_version.identifier] | @tsv'`.
  If `gh` is unavailable or lacks access, say so.
- Report secret-scan findings only by file and rule, never by value.

## 2. Outdated packages

```bash
yarn outdated
```

`yarn outdated` exits with 1 when anything is outdated; that is a result too.
Its *Current* column, or `yarn why <package>`, gives the installed version;
do not trust a range in `package.json`. In Yarn Classic,
`yarn info <package> version` gives the latest version on the registry, not
the installed one. Sort the result into the coupled groups of `deps-upgrade`:

| Group | Packages |
| --- | --- |
| Runtime | `eventemitter3` |
| TypeScript | `typescript`, `typescript-eslint` |
| Vitest | `vitest`, `@vitest/coverage-istanbul`, `vite` |
| Build | `tsup`, `esbuild` |
| Fallow | `fallow` (exact pin) and `fallow-rs/fallow@vN` in `ci.yml` |
| Git tooling | `lefthook`, `@commitlint/*` |
| Release | `release-it`, `@release-it/conventional-changelog` |
| Other dev tools | ESLint and its plugins, `@types/node`, `globals`, `jiti` |

Then check what Dependabot does not:

- action majors in `.github/workflows/*.yml` and
  `.github/actions/setup/action.yml`, against each action's latest release;
- the gitleaks version in `.github/workflows/secret-scan.yml`, against the
  latest [gitleaks release](https://github.com/gitleaks/gitleaks/releases);
- `.nvmrc` against the current Node.js Active LTS
  (<https://nodejs.org/en/about/previous-releases>). When the pinned major is
  in maintenance, report the Active LTS major as the candidate.

## 3. Report

Reply with:

1. **Security** table: severity, package, installed → fixed version, path
   (`yarn why`), shipped or dev-only, suggested action. A shipped advisory
   comes first and is consumer-visible.
2. **Outdated** table per coupled group: package, current, latest, upgrade
   type (patch, minor or major), risk notes from the release notes you read.
3. **Not covered by Dependabot**: action majors, gitleaks, `.nvmrc`, and the
   `fallow` major.
4. **Recommended order** of upgrades, one `deps-upgrade` group per change,
   with what each needs: the user's approval for `dependencies` ranges,
   `engines`, `packageManager` or `.nvmrc` (see [AGENTS.md](../../../AGENTS.md)),
   benchmarks, or a `size:check` explanation.

State which commands could not run (no network, no `gh` authentication).

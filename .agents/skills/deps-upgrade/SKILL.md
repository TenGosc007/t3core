---
name: deps-upgrade
description: Upgrade t3core's dependencies safely, one coupled group per change — the shipped eventemitter3, TypeScript with typescript-eslint, Vitest with its coverage provider, tsup with esbuild, Fallow with its CI action, Git and release tooling, GitHub Actions and the gitleaks pin. Use when asked to bump, upgrade or update a dependency, fix a vulnerability or Dependabot alert, review or finish a Dependabot pull request, or act on a deps-audit report.
---

# Upgrade dependencies

Upgrade one **coupled group** per change and per pull request, so a
regression points at one cause. Start from a clean working tree. If no audit
exists, run the read-only [`deps-audit`](../deps-audit/SKILL.md) skill first
and confirm the group and target versions with the user before editing.

## General rules

- Yarn Classic: `yarn upgrade <package>@<range>` for `dependencies`,
  `yarn add -D <package>@<range>` for `devDependencies`. Never use `yarn up`,
  which is Yarn 4, and never edit `yarn.lock` by hand. Finish with
  `yarn install --frozen-lockfile`, which CI runs.
- Changes to `engines`, `packageManager`, `.nvmrc` or the ranges in
  `dependencies` (today only `eventemitter3`) need the user's approval in the
  current request; see [AGENTS.md](../../../AGENTS.md). A `devDependencies`
  range bump with `yarn add -D` does not.
- Read the release notes of each major or minor upgrade and record the
  breaking changes that affect this repository.
- Commits are `chore(deps): …` for `dependencies`, `chore(deps-dev): …` for
  `devDependencies` and `ci(deps): …` for actions and the gitleaks pin, the
  same titles Dependabot uses. Commit only when the user asks.

## Coupled groups

| Group | Packages | Extra checks |
| --- | --- | --- |
| Runtime | `eventemitter3` | `yarn bench:lib`, `yarn bench:memory`. Consumer-visible: say so in the pull request |
| TypeScript | `typescript` + `typescript-eslint` | `yarn size:check`: type counts change with TypeScript, so `yarn size:check --update` may be needed. Run it only with the user's consent and explain the new limits in the pull request |
| Vitest | `vitest` + `@vitest/coverage-istanbul`, `vite` (a peer of Vitest) | `yarn test:coverage` |
| Build | `tsup` + `esbuild` | `yarn build`, then `nvm exec 18 node scripts/check-min-node.mjs` (the `engines.node` minimum) |
| Fallow | `fallow` (exact pin) + `fallow-rs/fallow@vN` in `ci.yml` | Move both together for a major: the action reads the CLI version from `package.json`. `yarn fallow`, `yarn fallow:dead-code` |
| Git tooling | `lefthook`, `@commitlint/*` | `yarn test --run` (hook tests), `yarn hooks:install` |
| Release | `release-it`, `@release-it/conventional-changelog` | `yarn test --run` (release tests); `yarn release:preview` only with the user's consent |
| Other dev tools | ESLint and its plugins, `@types/node`, `globals`, `jiti` | `yarn lint` |
| CI | action majors, gitleaks version + SHA-256 | The pull request's CI run; `secret-scan.yml` downloads and verifies the new archive |

For an advisory in a transitive package, find the direct dependency that
pulls it in with `yarn why <package>` and upgrade that dependency in its
group. If no release of it fixes the advisory, report that to the user; add
`resolutions` to `package.json` only with their approval.

For the gitleaks pin, update `version=` and the SHA-256 of
`gitleaks_<version>_linux_x64.tar.gz` in `secret-scan.yml` together, taking the
checksum from the release's `checksums.txt`.

A Node.js upgrade in `.nvmrc` needs approval. Follow the steps for updating
the development environment in
[Library consumers and maintainers](../../../CONTRIBUTING.md#library-consumers-and-maintainers),
then run the verification below on the new version.

## Verify (every group)

```bash
yarn install --frozen-lockfile
yarn release:check
```

`release:check` runs lint, the documentation check, TypeScript, tests with
coverage, Fallow, the dead-code check, `package:check` and `size:check`.
`test:coverage` runs both Vitest projects, so it includes the `tooling` hook
and release tests. Then run the group's extra checks.

Report what was upgraded (old → new), the breaking changes handled, and which
checks passed, failed or did not run.

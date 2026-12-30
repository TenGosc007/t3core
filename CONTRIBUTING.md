# Contributing to t3core

Read [ARCHITECTURE.md](ARCHITECTURE.md) for module boundaries, state and event
contracts, AI strategies, and session cancellation. Automated coding agents
also follow [AGENTS.md](AGENTS.md).

## Development environment

Use the versions pinned in the repository:

| Tool | Version | Source of truth |
| --- | --- | --- |
| Node.js | `22.23.5` | [`.nvmrc`](.nvmrc) |
| Yarn Classic | `1.22.22` | `packageManager` in [`package.json`](package.json) |
| Rust | `1.100.1` | [`rust/rust-toolchain.toml`](rust/rust-toolchain.toml) |

The development tools, including release-it, require a newer Node.js than
the published library. CI and the publication workflow read `.nvmrc` and
enable Corepack so Yarn follows the version in `packageManager`.

With [nvm](https://github.com/nvm-sh/nvm) installed, run these commands from
the repository root:

```bash
nvm install
nvm use
corepack enable
yarn --version
yarn install --frozen-lockfile
yarn hooks:install
yarn build:rust
```

`nvm install` and `nvm use` read `.nvmrc`. Corepack is included with the
pinned Node.js distribution and selects Yarn `1.22.22` for this project.
The `yarn --version` command should print `1.22.22`.

The engines of `t3core/rust` need Rust: install [rustup](https://rustup.rs),
which downloads the pinned toolchain and the WebAssembly target the first time
`cargo` runs in `rust/`. `yarn build:rust` compiles the engines and generates
the files that TypeScript imports. Run it after a checkout and after every
change in `rust/`: type checks, tests and the build need its output. The first
run also compiles the bindings generator, which takes longer.

The project keeps its existing Yarn Classic lockfile. Use Yarn for dependency
changes and commit `yarn.lock` together with the corresponding `package.json`
changes. Migrating to Yarn 4 is outside this environment setup.

[Dependabot](.github/dependabot.yml) opens monthly pull requests for npm
packages and GitHub Actions. Minor and patch npm updates are grouped as
`runtime` (`eventemitter3`), `typescript`, `vitest`, `build` and `dev-tools`
for everything else; majors arrive one per pull request. A bump inside a
declared range changes only `yarn.lock`. To review or finish one, or to
upgrade by hand, use the
[`deps-upgrade`](.agents/skills/deps-upgrade/SKILL.md) skill. Majors of
Fallow, the gitleaks version and `.nvmrc` are updated by hand; the
[`deps-audit`](.agents/skills/deps-audit/SKILL.md) skill reports them.

## Editor settings and GitHub templates

[`.editorconfig`](.editorconfig) defines UTF-8, LF line endings, two-space
indentation, a final newline, and trimming of trailing whitespace. Markdown
retains trailing spaces because two spaces can represent an intentional
line break. Enable EditorConfig support in your editor to apply these settings.

Use the [bug report form](.github/ISSUE_TEMPLATE/bug_report.yml) for a
reproducible problem and include the installed package version, environment,
minimal reproduction, and expected/actual behavior. The
[feature request form](.github/ISSUE_TEMPLATE/feature_request.yml) asks for
the use case, proposed API, alternatives, and compatibility concerns.

The [pull request template](.github/PULL_REQUEST_TEMPLATE.md) covers user
impact, compatibility and migration, verification results, and documentation
updates. Mark checks you ran and explain skipped ones; use a Conventional
Commit PR title as described below.

Report vulnerabilities privately as described in the
[security policy](SECURITY.md), never in a public issue. Participation in
issues, pull requests and discussions follows the
[Code of Conduct](CODE_OF_CONDUCT.md).

Keep the [README](README.md) short: features, installation, a quick start
and links. Detailed consumer documentation belongs in task-oriented guides in
[`docs/`](docs/README.md); add each new guide to the documentation index.

## Project skills

| Skill | Use it to |
| --- | --- |
| [`t3core-api-review`](.agents/skills/t3core-api-review/SKILL.md) | Review changes to the public API, behavior contracts, or npm package. |
| [`t3core-session-regression`](.agents/skills/t3core-session-regression/SKILL.md) | Reproduce or test session lifecycle, cancellation, and notification bugs. |
| [`t3core-architecture-review`](.agents/skills/t3core-architecture-review/SKILL.md) | Review module responsibilities, design patterns, and dependency direction for a structural change. |
| [`fallow`](.agents/skills/fallow/SKILL.md) | Investigate code health, unused code, duplication, and import cycles with the pinned Fallow version. |
| [`pr-description`](.agents/skills/pr-description/SKILL.md) | Draft an English Conventional Commit title and PR description from the current branch and the PR template. |
| [`t3core-docs`](.agents/skills/t3core-docs/SKILL.md) | Write or update documentation for a change, or audit the guides, JSDoc and migration notes against the code. |
| [`t3core-perf`](.agents/skills/t3core-perf/SKILL.md) | Choose and run the benchmarks and package checks for a change, read their results, prepare the benchmark report of a release, and extend the benchmarks for a new AI engine. |
| [`repo-structure`](.agents/skills/repo-structure/SKILL.md) | Audit or align the repository layout, README, docs index and community files with the standard shared with t3core-cli. |
| [`t3core-enumerations`](.agents/skills/t3core-enumerations/SKILL.md) | Add or use a member of an enumeration (variants, engines, phases, reasons, difficulties) and keep string literals out of runtime code. |
| [`t3core-leaks-and-races`](.agents/skills/t3core-leaks-and-races/SKILL.md) | Review a change for memory leaks, race conditions and render churn: what releases each resource, which generation checks guard a continuation, and how many snapshots an action publishes. |
| [`deps-audit`](.agents/skills/deps-audit/SKILL.md) | Report security advisories and outdated dependencies by coupled group, including what Dependabot does not cover; changes nothing. |
| [`deps-upgrade`](.agents/skills/deps-upgrade/SKILL.md) | Upgrade one coupled group of dependencies, or finish a Dependabot pull request, and verify it. |

In Codex, mention the skill with `$`, e.g. `$t3core-api-review`. In Claude
Code, use `/`, e.g. `/t3core-api-review`. For a PR draft with verification,
use `$pr-description main --run-checks` or `/pr-description main --run-checks`.
Without `--run-checks`, the skill validates the title but skips project
verification. It drafts text only and does not open a PR.

Edit workflow instructions in `.agents/skills`; the `.claude/skills` entries
delegate to those same files.

## Where changes go

`main` always holds code that can be released as a minor or patch version of
the current major. Breaking changes reach it only with the finished major release.

| Change | Branch from | Pull request to |
| --- | --- | --- |
| Compatible fix, documentation or maintenance | `main` | `main` |
| Any change for the next major version, breaking or not | `release/<VERSION>`, for example `release/4.0.0` | `release/<VERSION>` |
| The finished major release | — | `release/<VERSION>` to `main` |

- Create the release branch from an up-to-date `main` before the first
  breaking change. A change is breaking when the
  [API change checklist](#public-api-and-compatibility) asks for migration
  instructions; mark it with `!` or a `BREAKING CHANGE:` footer.
- A fix that both versions need goes to `main` first. Bring it to the release
  branch by [merging `main` into it](.github/PUBLISHING.md#prepare-a-major-version)
  locally: pull requests are squashed, which would make later merges repeat
  the same conflicts.
- Never merge a pull request marked as breaking into `main`, except the
  release pull request itself.

[Publishing to npm](.github/PUBLISHING.md#prepare-a-major-version) describes
how the release is made from that branch.

## Local Git checks and commit messages

[`lefthook.yml`](lefthook.yml) configures two local hooks:

| Hook | Check |
| --- | --- |
| `pre-commit` | [gitleaks](https://github.com/gitleaks/gitleaks) on staged changes when `gitleaks` is installed, otherwise skipped; then ESLint for staged JavaScript/TypeScript paths, including module extensions. Deleted paths are skipped. |
| `commit-msg` | Commitlint with [`commitlint.config.mjs`](commitlint.config.mjs), using Conventional Commits. |

Lefthook's development dependency normally installs the hooks during a local
dependency install. Run `yarn hooks:install` to ensure they are installed,
including after an install with scripts disabled. No project `prepare` or
install-time build hook is required. Published-package consumers do not
install these development dependencies.

The lint hook does not auto-fix files or change the Git index. It lints the
working-tree versions of staged paths, so a partially staged file is checked
with its unstaged edits too. Keep commits focused and use `yarn lint` for a
full check. Hook installation does not reset an existing `core.hooksPath`;
if you use another hook manager, reconcile that local setup before installing.

Install gitleaks (for example `brew install gitleaks`) to scan staged changes
for secrets before they are committed. CI scans the commits of every pull
request and every push to `main` with
[`secret-scan.yml`](.github/workflows/secret-scan.yml), whether or not the
hook ran. Add a reviewed false positive to [`.gitleaksignore`](.gitleaksignore)
by its fingerprint, with a comment that explains why it is safe; rotate a real
secret instead. The hook tests exclude the scan through `LEFTHOOK_EXCLUDE` and
test it with a stub, so they pass with or without gitleaks installed.

Use `type(scope): description`, with optional scope and `!` for a breaking
change. Examples:

```text
fix(game): reject invalid board indices
docs: explain session reset
feat(api)!: replace the session API
chore: release v2.0.0
```

Supported types are `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`,
`refactor`, `revert`, `style`, and `test`. Use a lowercase initial word in
the description, omit its trailing period, and keep the header within
100 characters. The conventional preset also checks body/footer formatting.
Describe required migrations in a `BREAKING CHANGE:` footer when applicable;
see the [API change checklist](#public-api-and-compatibility).
Refer to issues and pull requests in other repositories with the full
reference, such as `TenGosc007/t3core-cli#N`. A bare `#N` links to this
repository in the changelog.

CI still runs the complete lint, type, package, and test checks independently
of local hooks. On pull requests it also checks the PR title with commitlint,
including after title edits; use a Conventional Commit title and preserve it
when squash merging. CI disables commitlint's default merge-message ignores
for PR titles through [the PR configuration](commitlint-pr.config.mjs). It
does not validate the repository's historical commit range.
Local commit hooks keep the preset's normal ignores for Git-generated merges
and reverts. To check a proposed PR title manually:

```bash
printf '%s\n' 'fix(game): reject invalid board indices' | yarn commitlint:pr
```

## Verify changes

```bash
yarn build:rust
yarn test:rust
yarn lint
yarn ts:check
yarn test --run
yarn build
yarn package:check
yarn size:check
yarn bench:lib
```

Use `yarn test` for watch mode and `yarn test:coverage` to refresh the
coverage report. Both run two Vitest projects: `lib`, the library tests in
`src/tests`, which take about 15 seconds, most of them in the AI engine tests,
and `tooling`, the Git hook and release tests in `scripts` and the benchmark
helper tests in `benchmarks`, which take a little longer. Use `yarn test:lib --run` while
working on the library; run the full suite before opening a pull request.
`yarn fallow:dead-code` reports code that only tests use. `yarn test:rust` checks the
formatting of `rust/`, runs Clippy and the native Rust tests. `yarn release:check` builds and checks the Rust engines, then runs lint, the documentation check, TypeScript checks,
tests with coverage, Fallow health, the dead-code check, the package check and the size check in order, stopping on the first failure.
CI and local checks use the exact Fallow version declared in `package.json`.
Vitest measures coverage for the code exercised by tests. Fallow skips estimated
CRAP findings for `src/tests/**/*.test.ts` and still checks their cyclomatic
and cognitive complexity.

`yarn package:check` creates an npm tarball (building through `prepack`),
installs it in a temporary consumer project, and checks both types and runtime
behavior for ESM and CommonJS. It checks Node16 and NodeNext resolution for
both formats, Bundler resolution for ESM, and TypeScript's CommonJS
`import = require` syntax. Declaration checking uses `skipLibCheck: false`.
It also verifies ISC license metadata, that the installed archive contains
the complete [LICENSE](LICENSE) text from the repository, that `index.d.mts`
re-exports `index.d.ts`, that `llms.txt` links to the packaged version, and
that `docs/` is not in the archive.
The check needs npm and registry access to install runtime dependencies;
it removes its temporary project and tarball afterwards. CI, publication,
and `release:check` run this check automatically.
Consumer fixtures in `scripts/fixtures` run in the temporary project rather
than Vitest, so they are excluded from Fallow's source health analysis.

`yarn size:check` packs and installs the package the same way and measures
what consumers download and bundle: the npm archive, the installed files,
`dist` after gzip and brotli, and the code esbuild adds to an application for
`import { TicTacToe }` and for a single small helper. It also type-checks a
typical application, [`scripts/fixtures/type-cost`](scripts/fixtures/type-cost/consumer.ts),
against the package and counts the type instantiations and types TypeScript
creates: complex public types slow down consumers' editors and builds. The
check fails when a metric exceeds its limit in
[`scripts/package-limits.json`](scripts/package-limits.json). The limits allow
about 5% growth in size and 10% in type counts; type-check time is reported
without a limit. Counts also change with the TypeScript version. When a change
grows the package or its types on purpose, run `yarn size:check --update` and
explain the growth in the pull request. Keep the type-cost fixture to API that
the previous major version also has, so benchmark reports can compare them.
CI and `release:check` run this check.

TypeScript enables `noUncheckedIndexedAccess`, `noImplicitReturns`,
`noFallthroughCasesInSwitch`, `noUnusedLocals`, and `noUnusedParameters`
in addition to `strict`. Check that an indexed value exists before using it;
fix the underlying issue instead of adding a type assertion or `!`.
The unused-code checks also run during compilation. ESLint retains its
existing unused-variable rules for editor feedback and naming conventions;
prefix intentionally unused callback parameters with `_`. ESLint also
reports variant and built-in engine ID literals in runtime code under `src/`:
use `VARIANT.<NAME>` and `BUILTIN_ENGINE.<NAME>`, so an ID is renamed in one
place. Literals in type positions and in tests are fine; the
[`t3core-enumerations`](.agents/skills/t3core-enumerations/SKILL.md) skill
explains the pattern.

Release and hook integration tests use temporary Git repositories and require
Git to be available. Hook tests install Lefthook and create commits there to
check accepted/rejected messages and staged-file handling. Their fixture
commits and release tags stay in those temporary repositories.

For documentation-only changes, check claims against the implementation,
run changed examples, and run `yarn docs:check` and `git diff --check`.
`yarn docs:check` verifies relative links, links to files on the repository's
`main` branch and heading anchors. It also checks that `README.md`, which ships
in the npm package, links to files outside the package with repository URLs,
and that `llms.txt` can be rendered from the documentation index. CI and
`release:check` run it. Code checks are needed when the change also modifies
behavior, types, or configuration. The
[`t3core-docs`](.agents/skills/t3core-docs/SKILL.md) skill lists which documents
each kind of change touches.

### Performance benchmarks

Benchmarks measure what t3core costs an application, so a release with new
features does not slow down the games built on it. They run against the
packed package, like `package:check`, and use only the public API.

```bash
yarn bench:lib                         # Runtime cost, checked against budgets
yarn bench:lib --filter gomoku-15x15   # Only scenarios whose ID contains the text
yarn bench:lib --rounds 3 --json out.json
yarn bench:memory                      # Heap use and leak checks
yarn bench:lib --baseline 2.0.1        # Also compare with a published version
yarn bench:compare --baseline 2.0.1 --out report.md  # Release report
yarn bench:ai                          # Speed of the built-in AI engines
yarn bench:engines --rounds 3          # Rust engines next to their TypeScript versions
```

`yarn bench:lib` runs the [`library` suite](benchmarks/suites/library.mjs):
loading the module, creating and disposing games in every mode on every
board, `getCapabilities()` and `getVariants()`, `getSnapshot()`, `playMove()`
in PvP on every board, over whole games and separately in their first and
last quarter, with no, one and ten subscribers, and the longest event-loop
block while each built-in engine answers a move, which is how long a UI would
freeze. Each round runs in a fresh Node.js process. Creating a game with an AI
player runs in one more process per scenario, where V8 optimizes on the main
thread: background optimization gives different results from process to
process, which would show up as a difference between identical versions. A
comparison marks a change as noise when it is under 10%, or when the rounds of
both versions overlap. A single larger change can still be chance, so repeat
the comparison before reporting it. The table lists the median, p75, p99 and
the margin of
error of every scenario. It fails when a scenario exceeds its budget in
[`benchmarks/budgets.json`](benchmarks/budgets.json): the median of fast
synchronous operations, or the p99 of moves and AI replies. Alpha-beta
calculates synchronously by design, so its blocks are reported without a
budget.

Timing depends on the machine. CI runs `yarn bench:lib` in a separate job
that reports to the job summary without failing the build; budgets leave room
for slower machines. When a change makes a scenario slower on purpose, raise
its budget in the same pull request and explain why.

`yarn bench:memory` runs the [`memory` suite](benchmarks/suites/memory.mjs)
with `--expose-gc`. It reports the heap a started and a finished PvP game keep
on every board, and checks for leaks: disposed games, including games disposed
during an AI calculation, unsubscribed callbacks and handlers removed with
`off()` must all be collected. A leak check counts the objects still reachable
through a `WeakRef` after garbage collection; its budget is zero, so the
result does not depend on the machine and CI fails on a leak.
[`memory.test.mjs`](benchmarks/lib/memory.test.mjs) shows that the check
catches objects that are deliberately kept.

With `--baseline <version>`, the suite also runs against that version from
npm and adds tables comparing medians and p99 values. The two packages run in
separate processes and take turns in every round, so warm-up and background
load affect them alike. `yarn bench:compare --baseline <version>` produces the
report for a release: package size and type cost, the library suite over
three rounds and the memory suite, each next to the published version. Changes
under 10% are marked as noise; scenarios the older version does not support
show "—". See [Publishing to npm](.github/PUBLISHING.md#create-a-stable-release)
for when to run it.

`yarn bench:ai` runs the [`ai` suite](benchmarks/suites/ai.mjs): how long
each built-in engine takes to answer on every board and difficulty, in an
opening and a middle-game position, how long whole AI-vs-AI games take, and
how MCTS time grows with its number of simulations. It measures engine speed
rather than the cost of the library, so it has no budgets and CI does not run
it; run it when you change `src/ai/`, with `--baseline` to compare engines with
a release. Positions come from seeded engines and a fixed rule for human
moves, and `undo()` repeats the same reply, so every version with the same
engine answers the same positions.

`yarn bench:engines` runs the [`engines` suite](benchmarks/suites/engines.mjs):
each engine of `t3core/rust` next to the TypeScript engine with the same
`algorithm`, at every difficulty. It times the first move, two replies, whole
AI-vs-AI games and a cold start: a new process that imports the package and
gets the first move, including the compilation of the WebAssembly module. Both
engines get the same positions, seeds and number of samples, and the first
table states how many times faster Rust is. Short replies consist mostly of
the session's own work, so they hide the difference between the searches.
The suite reads the pairs from `getCapabilities()`: a variant joins when a
Rust engine supports it. It has no budgets and CI does not run it; run it when
you change `rust/`, `src/ai/engines/rust/` or the TypeScript engine a Rust one
follows.

When you add a scenario, read the variants and engines it needs from the
measured version (`VARIANT_IDS`, `TicTacToe.getCapabilities()`), so the suite
also runs against older versions that lack them.

### What to test and where

Tests protect behavior that consumers rely on; keep each behavior asserted in
one place.

- Test behavior through the facade: `TicTacToe` and the other exports of
  `@/index`. This covers moves, refusals, events, snapshots, lifecycle,
  cancellation and providers, which only show their defects when sessions,
  `Game` and AI run together. Find the closest suite with the
  [`t3core-session-regression`](.agents/skills/t3core-session-regression/SKILL.md)
  map before adding a file.
- Test internal modules directly only for algorithms with a large input
  space (alpha-beta search, win detection, the seeded RNG, difficulty
  properties) or for invariants the facade cannot reach. Prefer exhaustive or
  property checks, such as "expert never loses", over single positions.
- Do not assert the outcome of a particular random seed. Use a deterministic
  configuration (`expert`, a custom provider) or assert a property across
  many seeds. Seeds are for reproducing a sequence, not for choosing an answer.
- Control timing with deferred promises, never with sleeps or real timers
  that the test waits for.
- Remove code together with its tests when only tests use it; CI runs
  `yarn fallow:dead-code` to catch it. Do not add tests for trivial helpers
  that the facade tests already exercise.
- A regression test must fail before the fix. Public API changes also update
  `publicApi.test.ts`, the type contracts and the package consumer fixtures.
- Name every new runtime export in a guide in `docs/`:
  `src/tests/docsCoverage.test.ts` fails otherwise. Document the export; do not
  add an allow-list to the test.

`yarn package:check` is the end-to-end layer: it installs the packed package
and runs it from ES module and CommonJS consumers. `scripts/check-min-node.mjs`
runs the build on the minimum supported Node.js version; see
[Library consumers and maintainers](#library-consumers-and-maintainers).

## Public API and compatibility

Use this checklist for changes to exported values or types, behavior,
defaults, events, snapshot semantics, and session lifecycle:

1. Update the implementation and its JSDoc. Add intended public exports to
   `src/index.ts`; preserve existing imports and mode-specific facade types
   unless the change is deliberately incompatible.
2. Add regression tests for changed behavior. Update public API tests and
   package consumer fixtures when exports, declarations, or supported
   import patterns change. Run `yarn package:check` for those changes.
3. Update the relevant API description and examples in [README.md](README.md)
   or the [guides](docs/README.md) in the same change. Update
   [ARCHITECTURE.md](ARCHITECTURE.md) when module
   responsibilities, dependency direction, or documented contracts change.
4. For an incompatible change, include migration instructions in the relevant
   README section or a linked migration note in the same change. State who
   is affected, show the previous and replacement usage, and list required
   steps, including changed defaults or lifecycle handling. Keep historical
   release notes as a record of earlier behavior.
5. Use Conventional Commits for changes that reach `main`. Mark incompatible
   changes with `!` or a `BREAKING CHANGE:` footer and describe the required
   migration. The release tooling generates [CHANGELOG.md](CHANGELOG.md)
   from commit messages; release preparation sets the version. See
   [Publishing to npm](.github/PUBLISHING.md#conventional-commits).

Write code comments and new developer documentation in English; preserve
the language and formatting of existing documents. Public consumers import
from `t3core`; implementation modules should use their owning modules rather
than importing the package root back into the library.

## Package output

The build first compiles the Rust engines with `yarn build:rust`. It then
produces the files below for `t3core`, and the same four for `t3core/rust` as
`dist/rust.*`. The main entry contains no WebAssembly, which `yarn package:check`
verifies.

The build produces `dist/index.mjs` with `dist/index.d.mts` for ESM and
`dist/index.js` with `dist/index.d.ts` for CommonJS. The `import` and `require`
conditions in `exports` select the corresponding declarations first, then
the runtime entry. The top-level `types` field remains a fallback for older
TypeScript resolution.

Both bundles are minified ES2020: Node.js 18 and every evergreen browser run
`async`/`await`, spread, optional chaining and `??` natively, and downleveling
them made the bundles larger and slower. Applications that must support older
browsers transpile `node_modules` in their own build. Function names are not
preserved (`keepNames` is off): the helper calls it adds are side effects that
stop bundlers from dropping unused code, and the error classes set `name`
themselves. `package.json` declares `"sideEffects": false`, so a bundler can
drop the whole module when an application imports nothing from it; within
the module, the minified output keeps no `@__PURE__` annotations, so a single
helper still pulls in the code that module-level constants reference. The
size check reports both bundles.

After tsup, [`scripts/postbuild.mjs`](scripts/postbuild.mjs) replaces
`dist/index.d.mts` with a re-export of `dist/index.d.ts`, so the declarations
and their JSDoc ship once. It stops the build if tsup emits different
declarations for the two formats or a default export. It also writes
`llms.txt`, an index of the guides for AI tools, from
[`scripts/llms.template.md`](scripts/llms.template.md) and `docs/README.md`.
The file is generated and ignored by Git. The npm package contains `dist`,
`llms.txt`, `README.md`, `LICENSE` and `package.json`; the guides stay in the
repository.

`npm pack` and `npm publish` build through `prepack` so a missing or stale
`dist` is refreshed before packaging. There is no `prepare` hook: installing
the published package uses the included build and does not require developer
tools. Git checkouts need dependencies installed and `yarn build` before use.
The publication workflow uses `--ignore-scripts` only after the package check
has built and verified the artifacts.

## Library consumers and maintainers

The published package declares **Node.js >=18.0.0** in `engines.node`.
That declaration describes consumers of the built library. CI builds the
package with the pinned version, then runs `scripts/check-min-node.mjs` on the
`engines.node` minimum: it loads the CommonJS and ES module builds and plays
games without the development tools. Locally, run `yarn build`, then
`nvm exec 18 node scripts/check-min-node.mjs`. Raise `engines.node` only in a
major release, with a migration note. The pinned
Node.js and Yarn versions above describe contributors, CI, and release
tooling; consumers do not need to install this project's development tools.

To update the development environment, change `.nvmrc` or `packageManager`
as appropriate, update this guide, and verify installation and the quality
checks with those versions. Both workflows follow `.nvmrc` automatically.
The publication workflow separately installs npm 11 for Trusted Publishing.

See [Publishing to npm](.github/PUBLISHING.md) for release preparation,
GitHub authentication, prereleases, and OIDC publication.

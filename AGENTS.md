# Agent guide

`t3core` is a TypeScript npm library for Tic Tac Toe. Read
[ARCHITECTURE.md](ARCHITECTURE.md) for module responsibilities and contracts,
and [CONTRIBUTING.md](CONTRIBUTING.md) for setup and verification.

## Working rules

- Use the Node version in `.nvmrc` and Yarn from `packageManager`. Keep the
  Yarn Classic lockfile; use `yarn install --frozen-lockfile` for setup.
- Run `yarn build:rust` after a checkout and after every change in `rust/`; it
  generates files that type checks, tests and the build import. Keep
  `rust/engine/src/lib.rs` to value conversion and the search in plain Rust
  modules. An engine that claims the moves of a TypeScript engine needs a
  test that compares them.
- Run `yarn hooks:install` for local Git checks. Use Conventional Commit
  messages and PR titles; see [the commit guide](CONTRIBUTING.md#local-git-checks-and-commit-messages).
  Pre-commit lints staged paths; full checks remain required in CI.
- Breaking changes never go directly to `main`. While a major version is in
  preparation, branch its work from `release/<VERSION>` (for example
  `release/4.0.0`) and target pull requests at that branch; compatible fixes
  still go to `main`. If a change is breaking and no such branch exists, ask
  before continuing. See [Where changes go](CONTRIBUTING.md#where-changes-go).
- Actions that need the user's approval in the current request:
  - `git commit` and `git push`;
  - `yarn release`, and publishing a GitHub release (which triggers
    `publish.yml` and publishes to npm);
  - changes to `engines`, `packageManager`, `.nvmrc` or `dependencies` ranges
    in `package.json` (see [Library consumers and maintainers](CONTRIBUTING.md#library-consumers-and-maintainers)).
- Never read or commit `.env` files or `.npmrc`.
- Write code comments and new developer documentation in English. Preserve
  the language and conventions of existing documents; follow
  [`.editorconfig`](.editorconfig) for whitespace and line endings.
- Keep rules and state in `game`/`strategies`, move selection in `ai`,
  lifecycle and cancellation in `sessions`, and mode construction in `facade`.
  Keep UI dependencies outside the runtime library.
- Treat `src/index.ts` and `src/rust.ts` as the public API boundary. Internal barrels and
  source paths are not consumer imports. Edit sources, not generated `dist`.
- Preserve snapshot reference stability, frozen board arrays, notification
  ordering, and subscription cleanup. Check session generations after
  awaited work and callbacks; stale results must not mutate a reset game.
- Fix TypeScript errors with validation and narrowing instead of adding
  unchecked casts or non-null assertions.
- Model closed sets of names as a union type, a frozen list with a guard and
  a constant object, never a TypeScript `enum`. Runtime code refers to
  variant and engine IDs through `VARIANT` and `BUILTIN_ENGINE`; follow the
  [`t3core-enumerations`](.agents/skills/t3core-enumerations/SKILL.md) skill.
- Document consumer-visible changes in the same change: JSDoc, the task guide
  in `docs/`, troubleshooting and a migration row where they apply. Follow the
  [`t3core-docs`](.agents/skills/t3core-docs/SKILL.md) skill; verify claims
  against the code and run changed examples.
- Follow the [API change checklist](CONTRIBUTING.md#public-api-and-compatibility)
  when changing exports, types, behavior, or event contracts. Update the
  architecture document when responsibilities or dependencies change.

## Verification

For changes in `rust/`, run `yarn test:rust` and `yarn build:rust` first.
For code changes, run `yarn lint`, `yarn ts:check`, and the relevant tests
(`yarn test:lib --run` for the library, `yarn test --run` for the full suite
including tooling). Follow [What to test and where](CONTRIBUTING.md#what-to-test-and-where)
when adding or changing tests. Check the build with `yarn build`;
for exports, declarations, dependencies, or packaging changes use
`yarn package:check`, which also builds, and `yarn size:check` for the
package size limits. For changes to sessions, game state, rules, the facade,
dependencies or AI engines, run the benchmarks the
[`t3core-perf`](.agents/skills/t3core-perf/SKILL.md) skill lists, and review
new awaits, callbacks, timers, listeners and caches with the
[`t3core-leaks-and-races`](.agents/skills/t3core-leaks-and-races/SKILL.md) skill.
`yarn release:check` runs the full
quality gate without creating a release.

For documentation-only changes, check accuracy against the implementation,
run changed examples, and run `yarn docs:check` and `git diff --check`; add
tests when behavior changes.
Release commands and publication are described in
[Publishing to npm](.github/PUBLISHING.md).

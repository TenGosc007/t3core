# t3core documentation

Guides and references for the v2 API. Examples import from `t3core`; source
paths and internal modules are not supported consumer imports.

## Start here

- [Installation](../README.md#installation): the `next` tag, TypeScript and module formats.
- [Human vs AI](../README.md#human-vs-ai), [PvP](../README.md#pvp) and
  [AI vs AI](../README.md#ai-vs-ai): creating a game in each mode.

## Building an application

- [Observe and control a game](../README.md#observe-and-control-a-game):
  snapshots, subscriptions, lifecycle and move history.
- [Action results and errors](../README.md#action-results-and-errors):
  success, rejection, cancellation and AI failures.
- [Custom AI and setup screens](../README.md#custom-ai-and-availability):
  modes, variants, engines, difficulties and custom search parameters.
- [Framework integration](../README.md#framework-integration): React and SSR.

## Extending the engine

- [AI providers](ai-providers.md): discovering engines, implementing a provider,
  option metadata, the custom difficulty, cancellation and cleanup.

## Upgrading

- [v2 migration guide](v2-migration.md): changes from 1.x and between v2 prereleases.
- [Changelog](../CHANGELOG.md): release notes generated from commit messages.

## Reference

- [Public exports](../src/index.ts): every supported runtime value and type.
- [Architecture](../ARCHITECTURE.md): module responsibilities and contracts, for contributors.
- [Contributing](../CONTRIBUTING.md): setup, checks, commit messages and releases.

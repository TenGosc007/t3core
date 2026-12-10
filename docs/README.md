# t3core documentation

Task-oriented guides for the v2 API. Examples import from `t3core`; source
paths and internal modules are not supported imports. The current release
implements the classic 3×3 board; larger boards, Worker/WASM engines and
framework adapters are planned.

## Start here

- [Getting started](getting-started.md): requirements, installation, a first game and core concepts.
- [Play in each mode](game-modes.md): PvP, human vs AI, AI vs AI, and choosing the mode at runtime.

## Playing against the computer

- [Configure the AI](configure-the-ai.md): engines, difficulty presets, custom search parameters and seeds.
- [Build a setup screen](build-a-setup-screen.md): list modes, variants and AI options, and validate saved settings.

## Building an application

- [Render a game](render-a-game.md): snapshots, the board, phases, events and the AI-thinking indicator.
- [Control a game](control-a-game.md): stop, restart, undo, move history and concurrency.
- [Handle results and errors](handle-results-and-errors.md): action results, AI failures and configuration errors.
- [Use t3core with React](framework-integration.md): a hook, Strict Mode, SSR and other frameworks.

## Extending the engine

- [AI providers](ai-providers.md): implement and register your own engine, with option metadata and a custom difficulty.

## Upgrading

- [v2 migration guide](v2-migration.md): changes from 1.x and between v2 prereleases.
- [Changelog](https://github.com/TenGosc007/t3core/blob/main/CHANGELOG.md): release notes generated from commit messages.

## Reference

- [Troubleshooting](troubleshooting.md): common problems and their fixes.
- [Public exports](https://github.com/TenGosc007/t3core/blob/main/src/index.ts): every supported runtime value and type, with JSDoc.
- [Architecture](https://github.com/TenGosc007/t3core/blob/main/ARCHITECTURE.md): module responsibilities and contracts, for contributors.
- [Contributing](https://github.com/TenGosc007/t3core/blob/main/CONTRIBUTING.md): setup, checks, commit messages and releases.

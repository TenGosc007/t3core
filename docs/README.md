# t3core documentation

Task-oriented guides for t3core 4.0. Examples import from `t3core`, or from
`t3core/rust` for the engines written in Rust; source paths and internal modules are not supported imports. Eight variants are
implemented: classic 3×3, four in a row on 5×5, five in a row on 7×7, Gomoku on
15×15, Ultimate Tic Tac Toe on 9×9, and vanishing symbols on 3×3, 5×5 and 7×7; Worker engines and framework adapters are planned.

## Start here

- [Getting started](getting-started.md): requirements, installation, a first game and core concepts.
- [Play in each mode](game-modes.md): PvP, human vs AI, AI vs AI, board variants, early draws, Ultimate Tic Tac Toe and vanishing symbols, and choosing the mode at runtime.

## Playing against the computer

- [Configure the AI](configure-the-ai.md): alpha-beta, MCTS and random engines, difficulty presets, custom parameters and seeds.
- [Use the Rust engine](rust-engines.md): the WebAssembly engine of `t3core/rust`, and a TypeScript or Rust choice for players.
- [Build a setup screen](build-a-setup-screen.md): list modes, variants and AI options, and validate saved settings.

## Building an application

- [Play over a network](play-over-a-network.md): the remote mode, received moves, reconnecting and ending a game on both sides.
- [Render a game](render-a-game.md): snapshots, the board, phases, events and the AI-thinking indicator.
- [Control a game](control-a-game.md): stop, restart, undo, forfeits, agreed draws, saved games, move history and concurrency.
- [Handle results and errors](handle-results-and-errors.md): action results, AI failures and configuration errors.
- [Summarize a game](summarize-a-game.md): result summaries for result screens and rankings, the undo, pause and timing options, and measured move times.
- [Use t3core with React](framework-integration.md): a hook, Strict Mode, SSR and other frameworks.

## Extending the engine

- [AI providers](ai-providers.md): implement and register your own engine, with option metadata and a custom difficulty.

## Upgrading

- [Migrating to 5.0](v5-migration.md): from 4.x, for the `reason` of a win or draw, wins without a line, the remote mode, `localSymbol` and version 2 of game summaries.
- [Migrating to 4.0](v4-migration.md): from 3.x, for the new variant IDs and boards, the `smallBoards` and `markLimit` fields, the new snapshot fields, `removed` in the `move` event and custom AI providers.
- [Migrating to 3.0](v3-migration.md): from 2.x, for the new variant IDs and boards, the `drawRule` field, the `disabled` refusal, the new snapshot fields and the option unions.
- [Migrating to 2.0](v2-migration.md): from the 1.x `Game` class, and from 2.0.0 prereleases.
- [Changelog](https://github.com/TenGosc007/t3core/blob/main/CHANGELOG.md): release notes generated from commit messages.

## Reference

- [Troubleshooting](troubleshooting.md): common problems and their fixes.
- [Public exports](https://github.com/TenGosc007/t3core/blob/main/src/index.ts): every supported runtime value and type, with JSDoc.
- [Architecture](https://github.com/TenGosc007/t3core/blob/main/ARCHITECTURE.md): module responsibilities and contracts, for contributors.
- [Contributing](https://github.com/TenGosc007/t3core/blob/main/CONTRIBUTING.md): setup, checks, commit messages and releases.

# t3core

[![npm](https://img.shields.io/npm/v/t3core?label=npm)](https://www.npmjs.com/package/t3core) [![CI](https://github.com/TenGosc007/t3core/actions/workflows/ci.yml/badge.svg)](https://github.com/TenGosc007/t3core/actions/workflows/ci.yml) [![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](LICENSE)

A framework-independent TypeScript engine for Tic Tac Toe. One facade creates
a game, publishes its state and runs human and AI turns.

> Upgrading from 3.x? Follow [Migrating to 4.0](https://github.com/TenGosc007/t3core/blob/main/docs/v4-migration.md);
> from 2.x, continue from [Migrating to 3.0](https://github.com/TenGosc007/t3core/blob/main/docs/v3-migration.md);
> from 1.x, start with [Migrating to 2.0](https://github.com/TenGosc007/t3core/blob/main/docs/v2-migration.md).
> Looking for a terminal game? See [t3core-cli](https://github.com/TenGosc007/t3core-cli).

## Key features

- **Four modes**: local PvP, human vs AI, AI vs AI move by move or as
  paced autoplay, and remote play over your own network connection.
- **Eight variants**: classic 3×3, four in a row on 5×5, five in a row on 7×7,
  Gomoku on 15×15 and Ultimate Tic Tac Toe on 9×9, which end in a draw as soon as nobody can
  win any more, and vanishing symbols on 3×3, 5×5 and 7×7, where a player's
  oldest symbol disappears.
- **AI engines**: alpha-beta search and Monte Carlo tree search (plain and
  hybrid MCTS), each with `easy`, `normal`, `hard` and `expert` presets or
  custom parameters, a random engine, and your own providers.
- **Rust engine** (experimental): alpha-beta compiled to WebAssembly from the
  separate `t3core/rust` entry, with the same moves as the TypeScript one on every board.
- **Setup discovery**: frozen lists, type guards and capability queries for
  building a pre-game screen without casts.
- **Observable state**: frozen, cached snapshots and a `subscribe`/`getSnapshot`
  pair that fits React's `useSyncExternalStore`.
- **Game control**: undo, jumps through the move history with board previews,
  restart, stop and cancellation of pending AI work; undo and pause can be
  turned off.
- **Game summaries**: a serializable summary of each finished game, with the
  result, each player's moves and cells, the AI settings and optional move
  timing, for result screens and rankings.
- **Portable**: ESM and CommonJS, TypeScript declarations, no UI or DOM dependencies.

## Documentation

- [Documentation index](https://github.com/TenGosc007/t3core/blob/main/docs/README.md): all guides and references.
- [Getting started](https://github.com/TenGosc007/t3core/blob/main/docs/getting-started.md): install, create a game, render it and play.
- [Play in each mode](https://github.com/TenGosc007/t3core/blob/main/docs/game-modes.md): PvP, human vs AI and AI vs AI.
- [Play over a network](https://github.com/TenGosc007/t3core/blob/main/docs/play-over-a-network.md): two players on two devices.
- [Configure the AI](https://github.com/TenGosc007/t3core/blob/main/docs/configure-the-ai.md): difficulty presets, custom search and seeds.
- [Use the Rust engine](https://github.com/TenGosc007/t3core/blob/main/docs/rust-engines.md): the WebAssembly engine of `t3core/rust`.
- [Build a setup screen](https://github.com/TenGosc007/t3core/blob/main/docs/build-a-setup-screen.md): list modes, variants and AI options.
- [Summarize a game](https://github.com/TenGosc007/t3core/blob/main/docs/summarize-a-game.md): result summaries, undo/pause/timing options and move times.
- [Troubleshooting](https://github.com/TenGosc007/t3core/blob/main/docs/troubleshooting.md): common problems and their fixes.
- [Migrating to 5.0](https://github.com/TenGosc007/t3core/blob/main/docs/v5-migration.md), [Migrating to 4.0](https://github.com/TenGosc007/t3core/blob/main/docs/v4-migration.md), [Migrating to 3.0](https://github.com/TenGosc007/t3core/blob/main/docs/v3-migration.md), [Migrating to 2.0](https://github.com/TenGosc007/t3core/blob/main/docs/v2-migration.md) and the [changelog](https://github.com/TenGosc007/t3core/blob/main/CHANGELOG.md).
- `llms.txt` in the npm package: an index of these guides for AI coding tools,
  with links to the documentation of the installed version.

## Installation

```sh
npm install t3core
```

Requires Node.js 18 or newer; TypeScript projects need TypeScript 5.4 or newer.
ESM and CommonJS are supported, and the package needs no DOM, React or Worker
globals.

## Quick start

```js
import { TicTacToe } from 't3core';

const game = new TicTacToe({
  mode: 'singleplayer',
  ai: { difficulty: 'hard' }, // easy, normal (default), hard, expert or custom
});

// render is supplied by your application.
const renderGame = () => render(game.getSnapshot());
const unsubscribe = game.subscribe(renderGame);
renderGame();

await game.start();
const result = await game.playMove(4); // Your move in the center, then the AI reply.
if (result.status !== 'success') console.warn(result);

// When the board is removed for good:
unsubscribe();
game.dispose();
```

`O` always opens the game, and moves use zero-based, row-major cell indices.
Refusals and AI failures come back as results, not exceptions; see
[Handle results and errors](https://github.com/TenGosc007/t3core/blob/main/docs/handle-results-and-errors.md). The other modes:

```js
const pvp = new TicTacToe({ mode: 'pvp' }); // start(), then playMove() for each player
const demo = new TicTacToe({ mode: 'aivsai' }); // step() for one move, run() to the end
const online = new TicTacToe({ mode: 'remote', localSymbol: 'O' }); // plus receiveMove() for the opponent
```

Continue with [Getting started](https://github.com/TenGosc007/t3core/blob/main/docs/getting-started.md) for the full walkthrough.

## Contributing

See [CONTRIBUTING.md](https://github.com/TenGosc007/t3core/blob/main/CONTRIBUTING.md)
for setup, checks and package verification, and
[ARCHITECTURE.md](https://github.com/TenGosc007/t3core/blob/main/ARCHITECTURE.md)
for module responsibilities. Please follow the
[Code of Conduct](https://github.com/TenGosc007/t3core/blob/main/CODE_OF_CONDUCT.md) and report vulnerabilities as described in
the [security policy](https://github.com/TenGosc007/t3core/blob/main/SECURITY.md), not in public issues.

## License

t3core is licensed under the [ISC License](LICENSE).

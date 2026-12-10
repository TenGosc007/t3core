# t3core

[![npm](https://img.shields.io/npm/v/t3core?label=npm)](https://www.npmjs.com/package/t3core) [![npm next](https://img.shields.io/npm/v/t3core/next?label=next)](https://www.npmjs.com/package/t3core?activeTab=versions) [![CI](https://github.com/TenGosc007/t3core/actions/workflows/ci.yml/badge.svg)](https://github.com/TenGosc007/t3core/actions/workflows/ci.yml) [![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](LICENSE)

A framework-independent TypeScript engine for Tic Tac Toe. Use one facade to
create a game, observe its state and manage human or AI turns.

> This README describes the **v2 API**, published as prereleases on the npm
> `next` tag. The `latest` tag still installs 1.x. The v2 API may change between
> prereleases; see the [migration guide](docs/v2-migration.md).
>
> Looking for the CLI? See [t3core-cli](https://github.com/TenGosc007/t3core-cli).

## Key features

- **Three modes**: local PvP, human vs AI, and AI vs AI with `step()` and `run()`.
- **AI engines**: alpha-beta with `easy`, `normal`, `hard` and `expert` presets
  or custom search parameters, a random engine, and your own providers.
- **Setup discovery**: frozen lists, type guards and capability queries for
  building a pre-game screen without casts.
- **Observable state**: frozen, cached snapshots and a `subscribe`/`getSnapshot`
  pair that fits React's `useSyncExternalStore`.
- **Game control**: undo, jumps through move history, restart, stop and
  cancellation of pending AI work.
- **Portable**: ESM and CommonJS, TypeScript declarations, no UI or DOM dependencies.

## Documentation

- [Documentation index](docs/README.md): all guides and references.
- [Getting started](docs/getting-started.md): install, create a game, render it and play.
- [Play in each mode](docs/game-modes.md): PvP, human vs AI and AI vs AI.
- [Configure the AI](docs/configure-the-ai.md): difficulty presets, custom search and seeds.
- [Build a setup screen](docs/build-a-setup-screen.md): list modes, variants and AI options.
- [Troubleshooting](docs/troubleshooting.md): common problems and their fixes.
- [v2 migration guide](docs/v2-migration.md) and [changelog](CHANGELOG.md).

## Installation

```sh
npm install t3core@next
```

The v2 API is published on the `next` tag; `npm install t3core` installs 1.x,
whose API differs. TypeScript projects need TypeScript 5.4 or newer. ESM and
CommonJS are supported, and the package needs no DOM, React or Worker globals.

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

`O` always opens the game. Moves use zero-based, row-major cell indices.
Refusals and AI failures come back as results instead of exceptions. Only
errors thrown by your own subscribers or event handlers, or by a custom AI
provider's cleanup during `dispose()`, propagate. The other modes:

```js
const pvp = new TicTacToe({ mode: 'pvp' }); // start(), then playMove() for each player
const demo = new TicTacToe({ mode: 'aivsai' }); // step() for one move, run() to the end
```

Continue with [Getting started](docs/getting-started.md) for the full walkthrough.

## Contributing

See [CONTRIBUTING.md](https://github.com/TenGosc007/t3core/blob/main/CONTRIBUTING.md)
for setup, checks and package verification, and
[ARCHITECTURE.md](https://github.com/TenGosc007/t3core/blob/main/ARCHITECTURE.md)
for module responsibilities. Please follow the
[Code of Conduct](CODE_OF_CONDUCT.md) and report vulnerabilities as described in
the [security policy](SECURITY.md), not in public issues.

## License

t3core is licensed under the [ISC License](LICENSE).

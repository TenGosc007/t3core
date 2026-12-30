# Getting started

Install t3core, create a game, render its state and play a move. Examples
import from `t3core`; source paths are not supported imports.

## Requirements

- Node.js 18 or newer, or a browser with ES2020 support, which every
  evergreen browser has; the bundles are not downleveled further. Importing
  the package needs no DOM, React or Worker globals, so browser bundles work
  as well.
- ESM or CommonJS; both entry points ship TypeScript declarations.
- TypeScript 5.4 or newer for TypeScript projects: the declarations use
  `NoInfer` and const generics.

## 1. Install

```sh
npm install t3core
```

Upgrading from 1.x, whose `Game` class works differently? Follow
[Migrating to 2.0](v2-migration.md).

## 2. Create a game

`TicTacToe` takes a mode-specific configuration. Every other option has a
default: the `classic-3x3` variant, the human playing `O`, and alpha-beta at
`normal` difficulty.

```js
import { TicTacToe } from 't3core';

const game = new TicTacToe({ mode: 'singleplayer' });
```

Construction is synchronous and makes no moves. Invalid configuration throws
immediately, so a game that exists is always valid.

## 3. Render and subscribe

`getSnapshot()` returns the complete, frozen game state. `subscribe()` calls
you after every change and does not call you at registration, so render once
yourself:

```js
// render is supplied by your application.
const renderGame = () => render(game.getSnapshot());
const unsubscribe = game.subscribe(renderGame);
renderGame();
```

## 4. Start and play

```js
await game.start();
const result = await game.playMove(4); // Center cell; resolves after the AI reply.
if (result.status !== 'success') console.warn(result);
```

Moves use zero-based, row-major cell indices: `0`–`2` is the top row and `4`
is the center. `O` always opens the game; with `humanSymbol: 'X'`, `start()`
waits for the AI's opening move.

## 5. Restart and clean up

```js
await game.restart(); // New game with the same configuration.

// When the board is removed for good:
unsubscribe();
game.dispose();
```

`dispose()` cancels pending AI work, releases its resources and removes
listeners. The last snapshot stays readable; later actions are refused.

## Core concepts

| Concept | Summary | Guide |
| --- | --- | --- |
| Mode | `pvp`, `singleplayer`, `aivsai` or `remote`; each instance exposes only its mode's actions. | [Play in each mode](game-modes.md) |
| Snapshot | Frozen, cached state for rendering: board, phase, result, legal moves, history. | [Render a game](render-a-game.md) |
| Phase | Lifecycle state such as `human-turn`, `ai-thinking` or `finished`. | [Render a game](render-a-game.md#phases) |
| Action result | Actions resolve to `success`, `rejected`, `aborted` or `error` instead of throwing. | [Handle results and errors](handle-results-and-errors.md) |
| AI engine | Alpha-beta or Monte Carlo tree search with difficulty presets or custom parameters, random, or your own provider. | [Configure the AI](configure-the-ai.md) |

## Next steps

- [Play in each mode](game-modes.md): PvP, human vs AI and AI vs AI.
- [Play over a network](play-over-a-network.md): two players on two devices.
- [Configure the AI](configure-the-ai.md): difficulty, custom parameters and seeds.
- [Build a setup screen](build-a-setup-screen.md): list modes, variants and AI options.
- [Use t3core with React](framework-integration.md).

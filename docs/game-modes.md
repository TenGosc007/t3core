# Play in each mode

t3core has three modes. Each instance exposes only the actions of its mode,
at runtime and in TypeScript: human-driven games have `start()` and
`playMove()`, AI-vs-AI games have `step()` and `run()`.

| Mode | Players | Entry points | After restart |
| --- | --- | --- | --- |
| `pvp` | Two humans on one device | `start()`, then `playMove(index)` | Human turn |
| `singleplayer` | One human against one AI | `start()`, then `playMove(index)` | Starts automatically, including an AI opening |
| `aivsai` | Two AI players | `step()` or `run()` | `ai-ready`; call `step()` or `run()` again |

Symbols are always `O` and `X`, and `O` always opens the game.

## Player vs player

```js
import { TicTacToe } from 't3core';

const game = new TicTacToe({ mode: 'pvp' });
await game.start();
await game.playMove(4); // O
await game.playMove(0); // X
```

`playMove()` applies the move for the current player. Render from the
snapshot as described in [Render a game](render-a-game.md).

## Human vs AI

```js
import { TicTacToe } from 't3core';

const game = new TicTacToe({
  mode: 'singleplayer',
  humanSymbol: 'X', // The AI plays O and opens the game.
  ai: { engine: 'alphabeta', difficulty: 'hard', seed: 123 },
});

await game.start(); // Resolves after the AI's opening move.
const [cell] = game.snapshot.legalMoves; // Any free cell; the AI may hold the center.
const result = await game.playMove(cell); // Resolves after the AI's reply.
```

- `humanSymbol` defaults to `O`, so by default the human opens.
- `playMove()` resolves only after the AI has replied. To react to the human
  move itself, for example with a sound, listen to `on('move')`, which fires
  before the AI starts.
- A human move that ends the game gets no AI reply.
- `ai` defaults to alpha-beta at `normal` difficulty; see
  [Configure the AI](configure-the-ai.md).

## AI vs AI

```js
import { TicTacToe } from 't3core';

const game = new TicTacToe({
  mode: 'aivsai',
  aiPlayers: [
    { engine: 'alphabeta', difficulty: 'hard', seed: 1 }, // O
    { engine: 'random', seed: 2 },                        // X
  ],
});

await game.step(); // Exactly one move; no start() needed.
const result = await game.run(); // Remaining moves to a win or draw.
if (result.status === 'success') console.log(result.value); // { status: 'draw' } or a win.
```

- `aiPlayers` lists the `O` player first. Each player gets its own engine
  instance, even with identical configurations.
- Omitting `aiPlayers` gives two alpha-beta players at `normal` difficulty:
  `new TicTacToe({ mode: 'aivsai' })`.
- `stop()` interrupts `run()`; `step()` or `run()` resumes it. Calling `run()`
  after the game has finished returns the same result without new moves.

### Watch AI vs AI move by move

Pass `moveDelayMs` to pause before each move, so people can follow the game:

```js
import { TicTacToe } from 't3core';

const game = new TicTacToe({ mode: 'aivsai' });
const result = await game.run({ moveDelayMs: 600 }); // Resolves at the end of the game.
```

- During each pause the phase is `ai-ready`; it becomes `ai-thinking` only while
  a move is calculated, so a thinking indicator stays off during the pauses.
- The run holds the game: `step()` and another `run()` are refused with `busy`,
  so moves never overlap.
- `stop()`, `restart()`, a valid undo and `dispose()` end a pause at once and
  leave no timer behind. Call `run({ moveDelayMs })` again to continue after
  `stop()`, `restart()` or undo.
- `moveDelayMs` must be a number from 0 to 2147483647; `0` or omitting it plays
  without pauses. Other values make `run()` reject with `TypeError` or `RangeError`.

## Choosing the mode at runtime

A literal `mode` gives the exact instance type. When the mode comes from user
input, type the options with a union and narrow the instance by `game.mode`:

```ts
import { TicTacToe, type HumanOptions, type TicTacToeOptions } from 't3core';

// PvP or singleplayer: the instance always has start() and playMove().
const options: HumanOptions = vsComputer ? { mode: 'singleplayer' } : { mode: 'pvp' };
const human = new TicTacToe(options); // HumanInstance
await human.start();

// Any mode: narrow before calling mode-specific actions.
const selected: TicTacToeOptions = loadOptions(); // Supplied by your application.
const game = new TicTacToe(selected);
if (game.mode === 'aivsai') await game.run();
else await game.start();
```

To validate a mode read from settings or a command line, use `isSessionMode()`;
see [Build a setup screen](build-a-setup-screen.md).

## Next steps

- [Configure the AI](configure-the-ai.md).
- [Control a game](control-a-game.md): stop, restart, undo and history.

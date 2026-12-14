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

## Board variants

`variant` selects the board. Every variant works in every mode, with every
built-in AI engine.

| Variant | Board | Wins | Draw |
| --- | --- | --- | --- |
| `classic-3x3` (default) | 3×3 | 3 in a row | When the board is full |
| `four-in-row-5x5` | 5×5 | 4 in a row | As soon as no line can be completed |
| `five-in-row-7x7` | 7×7 | 5 in a row | As soon as no line can be completed |
| `gomoku-15x15` | 15×15 | 5 in a row (Gomoku) | As soon as no line can be completed |

A row, a column or either diagonal counts, and a longer run also wins. On
`gomoku-15x15` this is freestyle Gomoku: six or more in a row win too, and
there are no opening restrictions.

```js
import { TicTacToe } from 't3core';

const game = new TicTacToe({ mode: 'singleplayer', variant: 'five-in-row-7x7' });
await game.start();
await game.playMove(24); // The center cell; indices run from 0 to 48.
```

### Early draws on the larger boards

On the larger boards, players would often fill the last cells although nobody
can win any more. These variants end in a draw as soon as neither player can still
complete a line:

- A line is still possible for a player while it holds none of the
  opponent's symbols and its empty cells do not exceed that player's remaining
  moves. With `n` empty cells, the player to move has `ceil(n / 2)` moves left
  and the other player `floor(n / 2)`.
- The draw finishes the game like any other: the move emits `finished` with
  `{ result: { status: 'draw' } }`, the phase becomes `finished` and
  `legalMoves` is empty, while some cells of `board` stay empty.
- The rule never ends a game that some order of the remaining moves could
  still win. Undo returns to a running position as usual.

`snapshot.variant.drawRule` reports the rule of a variant: `'full-board'` or
`'no-winnable-line'`. To pick a board on a setup screen, see
[Build a setup screen](build-a-setup-screen.md); for the AI on the larger
boards, see [Configure the AI](configure-the-ai.md#on-the-larger-boards).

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
- `stop()` interrupts `run()`; `step()` or `run()` resumes it. A game created
  with `pause: false` refuses `stop()`; `restart()` and `dispose()` still end a
  run. Calling `run()` after the game has finished returns the same result
  without new moves.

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
  `stop()`, `restart()` or undo. With `pause: false` or `undo: false`, the
  refused `stop()` or undo leaves the run going.
- `moveDelayMs` must be a number from 0 to 2147483647; `0` or omitting it plays
  without pauses. Other values make `run()` reject with `TypeError` or `RangeError`.

### Keep AI vs AI running after restart and undo

`restart()` returns AI vs AI to `ai-ready` and undo never starts the AI. For a
viewer that should keep playing until someone presses stop, remember that the
game is being watched and call `run()` again:

```js
function watch(game, moveDelayMs) {
  let watching = false;
  const play = () => {
    if (watching) void game.run({ moveDelayMs }); // The result is in the snapshot.
  };
  return {
    start() { watching = true; play(); },
    stop() { watching = false; return game.stop(); },
    async restart() { const result = await game.restart(); play(); return result; },
    undoTo(target) {
      const result = game.undoTo(target);
      if (result.status === 'success') play();
      return result;
    },
    dispose() { watching = false; game.dispose(); },
  };
}
```

- `restart()` and a successful `undoTo()` release the game synchronously, so the
  next `run()` starts at once; the interrupted run resolves as `aborted`.
- A `run()` while another is going is refused with `busy`, so `play()` never
  starts a second run.
- Clear the flag before `stop()` and `dispose()`, so a restart that resolves
  afterwards does not resume the game.
- A run that ends with an AI error stays stopped until the next restart or undo.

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

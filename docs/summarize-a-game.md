# Summarize a finished game

`summarizeGame(snapshot)` turns a finished game into one frozen object: the
result, each player's moves and cells, the AI configurations and, when you
enable timing, how long the game and each player's moves took. Use it for
result screens, to analyze AI-vs-AI games or to submit games to a ranking.
Three game options, `undo`, `pause` and `timing`, decide what a game allows
and measures.

## Choose undo, pause and timing

Pass the options to the constructor in any mode. Omitted options keep the
default behavior.

| Option | Default | Effect |
| --- | --- | --- |
| `undo` | `true` | `false` refuses `undo()` and `undoTo()` with `disabled`; `canUndo` is always `false` and `undoTargets` empty. |
| `pause` | `true` | `false` refuses `stop()` with `disabled`. |
| `timing` | `false` | `true` measures the game and each player's move time in `snapshot.timing` and in the summary. |

Timing measures a game that can be neither undone nor paused, so
`timing: true` requires `undo: false` and `pause: false`. TypeScript reports
the other combinations, and the constructor throws
`TypeError: Option timing requires undo: false and pause: false.` for
JavaScript callers. Each option must be a boolean; `undefined` keeps the
default.

```js
import { TicTacToe } from 't3core';

// A ranked game: no undo, no pause, timed.
const ranked = new TicTacToe({
  mode: 'singleplayer',
  ai: { difficulty: 'hard' },
  undo: false,
  pause: false,
  timing: true,
});
```

A `disabled` refusal changes nothing and does not cancel a pending AI reply.
`dispose()` still works, and `restart()` starts a new game. A disposed game
refuses every action with `disposed`, even one that its options disable.

## Read the summary

Call `summarizeGame()` with a snapshot. It reads nothing but the snapshot, so it
also works for a snapshot you stored or one read after `dispose()`. While the
position is still running it returns `null`, for example after `undo()` reopens
a finished game.

```js
import { TicTacToe, summarizeGame } from 't3core';

const game = new TicTacToe({ mode: 'singleplayer', ai: { difficulty: 'hard' } });
game.on('finished', () => {
  const summary = summarizeGame(game.getSnapshot());
  if (summary) showResults(summary);
});
await game.start();
```

A singleplayer game on the classic board that the AI won, with timing:

```json
{
  "schemaVersion": 2,
  "mode": "singleplayer",
  "variant": "classic-3x3",
  "settings": { "undo": false, "pause": false, "timing": true },
  "result": "win",
  "winner": "X",
  "endReason": "line",
  "humanSymbol": "O",
  "localSymbol": null,
  "outcome": "loss",
  "winningLines": [[2, 4, 6]],
  "totalMoves": 6,
  "movesToWin": 3,
  "gameTimeMs": 9214.6,
  "players": {
    "O": { "moves": 3, "cells": [0, 1, 3], "boardShare": 0.3333333333333333, "smallBoardsWon": null, "timeMs": 8803.2, "ai": null },
    "X": {
      "moves": 3,
      "cells": [2, 4, 6],
      "boardShare": 0.3333333333333333,
      "smallBoardsWon": null,
      "timeMs": 3.1,
      "ai": { "engine": "alphabeta", "difficulty": "hard", "custom": null, "seed": 7 }
    }
  },
  "board": { "rows": 3, "columns": 3, "totalCells": 9, "occupiedCells": 6, "emptyCells": 3, "fillRatio": 0.6666666666666666 }
}
```

The times depend on the players and the machine.

| Field | Contains |
| --- | --- |
| `schemaVersion` | `2`, or `1` in summaries stored by t3core 3.x and 4.x, which lack `endReason`; changes when the shape changes incompatibly |
| `mode`, `variant` | The mode and the variant ID |
| `settings` | The game's `undo`, `pause` and `timing` options |
| `result`, `winner` | `'win'` with the winning symbol, or `'draw'` with `null` |
| `endReason` | `'line'` for a completed line, or `'resignation'`, `'timeout'` or `'abandonment'` after a [forfeit](control-a-game.md#end-a-game-early); for a draw `'position'` when the rules ended the game, or `'agreement'` |
| `humanSymbol`, `localSymbol` | The human's symbol in singleplayer and the local player's in a remote game; otherwise `null` |
| `outcome` | `'win'`, `'loss'` or `'draw'` for that player; `null` in PvP and AI vs AI |
| `winningLines` | Every line the final move completed, as zero-based cells; one move can complete several. On `ultimate-9x9`, the lines of the winning small boards. Empty for a draw or a forfeit. |
| `totalMoves`, `movesToWin` | Moves of both players, and the moves the winner made to complete a line (`null` for a draw or a forfeit) |
| `gameTimeMs` | Game time in milliseconds with timing, otherwise `null` |
| `players.O`, `players.X` | Each player's `moves`, occupied `cells` in ascending order, `boardShare` (cells divided by all cells), `smallBoardsWon` (on `ultimate-9x9` the numbers of the small boards won, otherwise `null`), `timeMs` with timing (otherwise `null`) and `ai` |
| `board` | `rows`, `columns`, `totalCells`, `occupiedCells`, `emptyCells` and `fillRatio` (occupied divided by all cells) |

- Ratios and times are not rounded; format them in your UI.
- The larger boards end in a draw as soon as no line can be completed, so a
  draw can leave cells empty and `fillRatio` below 1.
- On the vanishing variants `moves` and `totalMoves` count every move, while
  `cells`, `boardShare` and `board` describe the symbols left at the end.
- On `ultimate-9x9`, `smallBoardsWon.length` is the number of small boards a
  player won. The winner can have fewer than the opponent: only three in a line
  decide the game. The field is optional in the type because summaries stored
  by t3core 4.0 do not have it; `summarizeGame()` always sets it.
- The move order stays in `snapshot.moves`; `cells` are sorted.

## AI players

`players.O.ai` and `players.X.ai` are `null` for humans and describe each AI
after its defaults are filled in:

| Engine | `difficulty` | `custom` | `seed` |
| --- | --- | --- | --- |
| `alphabeta` | A preset, `'normal'` when omitted, or `'custom'` | With `'custom'`, `{ maxDepth, mistakeRate }` including defaults; otherwise `null` | The configured seed, or `null` |
| `mcts` | A preset, `'normal'` when omitted, or `'custom'` | With `'custom'`, `{ iterations, exploration }` including defaults; otherwise `null` | The configured seed, or `null` |
| `random` | `null` | `null` | The configured seed, or `null` |
| `external` | `null` | `null` | `null` |

An engine registered through `aiProviders`, such as the
[Rust engine](rust-engines.md), is reported as `external`, with its registration
ID in `provider` and its settings in `configuration`:

```json
{
  "engine": "external",
  "difficulty": null,
  "custom": null,
  "seed": null,
  "provider": "alphabeta-rust",
  "configuration": { "difficulty": "hard", "custom": null, "seed": 7 }
}
```

`configuration` contains the `difficulty`, `custom` parameters and `seed` that
the engine declares in its metadata, with defaults filled in, and `null` for
those it lacks. Its other options are not part of the summary. To show the
level of any AI:

```js
const { ai } = summary.players.X;
const level = ai?.engine === 'external' ? ai.configuration?.difficulty : ai?.difficulty;
```

The same descriptions are in `snapshot.players` from the moment the game is
created. Two fields are optional in the type because stored snapshots can lack
them: `provider` in those of t3core 3.0, and `configuration` in those of 4.1
and older.

A seed reproduces the moves of the first game of an instance only:
`restart()` continues each engine's random sequence.

## Measured time

With `timing: true`, `snapshot.timing` holds `{ gameTimeMs, playerTimeMs: { O, X } }`
in milliseconds, up to the latest move, a forfeit or an agreed draw; after a win or draw it
covers the whole game. Without timing it is `null`.

- **Game time** is wall-clock time from the first `start()`, or the first
  `step()` or `run()` in AI vs AI, to the latest move. In AI vs AI it includes
  `moveDelayMs` pauses and the time before the next `step()`.
- **A human's time** runs from the start of the turn, at the start of the game
  or the previous move, to the accepted move. Refused moves do not stop it.
- **A remote opponent's time** ends when the move arrives, so it includes the
  time the messages take.
- **An AI's time** runs from the request to the engine's answer, without
  `moveDelayMs` pauses or the time before the next `step()`, so engines
  compare fairly at any pace. An engine that yields while it calculates, such
  as `mcts`, also lets other work of your application run in that time.
- **A forfeit or agreed draw** adds the unfinished turn to the player whose turn it was, which
  after a forfeit can be the other player.
- `restart()` starts a new measurement. A human-driven game starts it at once,
  AI vs AI at its next `step()` or `run()`.
- The clock keeps running while the page is hidden; the game cannot be paused.

The time is read from `performance.now()` when moves happen; nothing ticks in
between, so `snapshot.timing` changes only with a move, an early end or a restart.

Times measured in the player's browser or process can be manipulated. When a
ranking depends on them, measure on your server as well.

### Show a running clock

`game.getTurnElapsedMs()` returns the time spent in the current turn so far.
Add it to the player's measured time to show a clock that runs between moves:
the sum is the time the move will record. Reading it publishes nothing, so
poll it from your own timer instead of a subscription.

```js
import { TicTacToe } from 't3core';

const game = new TicTacToe({ mode: 'pvp', undo: false, pause: false, timing: true });

function showClock() {
  const { timing, currentPlayer } = game.getSnapshot();
  const shownMs = timing.playerTimeMs[currentPlayer] + game.getTurnElapsedMs();
  console.log(`${currentPlayer}: ${(shownMs / 1000).toFixed(1)} s`);
}

const timer = setInterval(showClock, 100);
game.on('finished', () => clearInterval(timer));
await game.start();
// When the player leaves before the end: clearInterval(timer); game.dispose();
```

| Phase | `getTurnElapsedMs()` |
| --- | --- |
| `human-turn`, `remote-turn` | Time since the previous move, or since the game started |
| `ai-thinking` | Time since the AI's calculation started; `0` until it starts |
| `idle`, `ai-ready`, `paused`, `finished`, `error`, `disposed` | `0`; in AI vs AI this includes `moveDelayMs` pauses, which the AI's time leaves out |

Without the timing option it returns `null`. After `restart()` it counts the
new game's first turn.

## Store or send a summary

The summary contains only numbers, strings, booleans, `null`, arrays and
plain objects, so `JSON.stringify(summary)` stores or sends it as is. Check
`schemaVersion` when you read stored summaries, and `isWinReason()` or
`isDrawReason()` when you read a reason from untrusted data; `WIN_REASONS` and
`DRAW_REASONS` list them. To accept only fair ranked
games, check `settings.undo === false` before storing a result.

## Next steps

- [Control a game](control-a-game.md): undo, stop and restart in detail.
- [Render a game](render-a-game.md): the snapshot fields, including `timing`.
- [Configure the AI](configure-the-ai.md): the presets and custom parameters the summary reports.

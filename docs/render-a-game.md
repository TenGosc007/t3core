# Render a game

Render from the snapshot, update on `subscribe`, and use gameplay events only
for side effects such as sounds or animations.

## Snapshots and subscriptions

```js
const renderGame = () => render(game.getSnapshot());
const unsubscribe = game.subscribe(renderGame);
renderGame(); // Registration does not notify.
```

- `getSnapshot()` and `subscribe()` are bound, stable functions, so they can be
  passed directly to state libraries such as React's `useSyncExternalStore`.
- The snapshot is frozen and cached. Repeated reads return the same reference
  until the state changes, and a phase-only change keeps the board,
  legal-moves, moves and undo-target arrays. Disposal is the exception: it
  replaces `undoTargets` with an empty array even though the board is unchanged.
  `settings` and `players` are the same objects for the whole game, and
  `timing` changes only with a move or a restart.
- `subscribe()` notifies after every change, including phase changes without a
  move. Each registration returns its own idempotent unsubscribe function.
- `game.snapshot` is the same object as `getSnapshot()`.

## Snapshot fields

| Field | Contains |
| --- | --- |
| `board` | Frozen row-major cells (see below) |
| `currentPlayer` | `O` or `X`, the player to move. After a win or draw it names the player who would move next, so read the outcome from `gameStatus` and do not prompt for a move. |
| `gameStatus` | `{ status: 'running' }`, a win `{ status: 'win', winner, lines }`, or `{ status: 'draw' }` |
| `phase` | Lifecycle state (see below) |
| `canPlay`, `legalMoves` | Whether human input is accepted, and the zero-based legal cell indices |
| `mode`, `humanSymbol`, `variant` | The mode, the human symbol in singleplayer (otherwise `null`) and the variant descriptor |
| `movesCount`, `moves` | Moves in the current position, and the `{ player, position }` list that produced it |
| `canUndo`, `undoTargets` | Undo availability and the positions `undoTo()` can restore; see [Control a game](control-a-game.md) |
| `settings` | The game's `undo`, `pause` and `timing` options, with defaults applied |
| `players` | `{ O, X }`: each AI player's engine, difficulty, custom parameters and seed, or `null` for a human |
| `timing` | With `timing: true`, `{ gameTimeMs, playerTimeMs: { O, X } }` up to the latest move; otherwise `null`. See [Summarize a game](summarize-a-game.md#measured-time) |
| `error` | A serializable AI failure, or `null` |

## The board

Cells are listed row by row, `variant.columns` cells per row, so lay out the
grid from the snapshot's `variant` rather than assuming 3×3. An empty cell
holds its one-based label (`index + 1`); an occupied cell holds `'O'` or `'X'`.
Actions, legal moves and events always use the zero-based index:

```js
const { board } = game.getSnapshot();
board.forEach((field, index) => {
  const empty = typeof field === 'number'; // Do not compare the label with the index.
  drawCell(index, empty ? null : field);
});
```

To draw an earlier position, such as a history preview, build its board with
`replayBoard()`; see [Move history](control-a-game.md#move-history).

A win lists every line its final move completed, as zero-based indices, for
example `{ status: 'win', winner: 'O', lines: [[0, 4, 8]] }`. One move can
complete two lines, so highlight `gameStatus.lines.flat()`. On the larger
boards a line has `variant.winLength` cells, and a run longer than that is
reported as each overlapping line it contains; `lines.flat()` still covers it.

## Phases

| Phase | Meaning | Modes |
| --- | --- | --- |
| `idle` | Created; not started yet | all |
| `human-turn` | Waiting for `playMove()` | `pvp`, `singleplayer` |
| `ai-thinking` | An AI move is being calculated | `singleplayer`, `aivsai` |
| `ai-ready` | Waiting for `step()` or `run()`, or pausing between moves of `run({ moveDelayMs })` | `aivsai` |
| `paused` | Stopped with the position kept; resume with `start()`, `step()` or `run()` | all |
| `finished` | Won or drawn; `gameStatus` holds the result | all |
| `error` | An AI calculation failed; `error` holds the details | `singleplayer`, `aivsai` |
| `disposed` | Permanently closed; the last position stays readable | all |

TypeScript narrows the snapshot by `phase`: in `finished`, `gameStatus` is a win
or draw; in `error`, `error` is not `null`. Disable input unless `canPlay` is true.

## Gameplay events

```js
const onMove = ({ player, position }) => playSound(player, position);
game.on('move', onMove);
// Later, with the same function reference:
game.off('move', onMove);
```

| Event | Payload | When |
| --- | --- | --- |
| `move` | `{ player, position }` | A move was applied |
| `turn` | `{ player }` | Control passes to the next player, including the opening human turn |
| `ai-thinking` | `{ player }` | An AI calculation is about to start |
| `finished` | `{ result }` | The game was won or drawn |

The snapshot is published before its event, so a handler can read the new
state. In singleplayer, subscribers see the human move with `ai-thinking`, then
the AI reply with `human-turn` or `finished`.

## Showing that the AI is thinking

Built-in calculations usually finish within a frame, and on the larger boards
mostly within a few tens of milliseconds, so an indicator shown for every
`ai-thinking` snapshot flickers. Show it after a short delay, and clear the
timer when the phase changes:

```js
let timer;
game.subscribe(() => {
  clearTimeout(timer);
  if (game.getSnapshot().phase === 'ai-thinking') timer = setTimeout(showSpinner, 150);
  else hideSpinner();
});
```

The `alphabeta` and `random` engines calculate synchronously on the main
thread. While they calculate, the timer cannot fire and the page cannot
repaint; the result is published before the timer gets its turn, which clears
it. A deep alpha-beta search on the larger boards, such as `expert` on 15×15 or
a deep custom search, takes up to about a quarter of a second and therefore
pauses the page without showing the indicator.

The `mcts` engine yields to the event loop about every 12 ms, so the timer
fires, the indicator appears and the page repaints during a long calculation.
To show progress with another engine, use a provider that calculates in a
Worker; see [AI providers](ai-providers.md).

## Next steps

- [Control a game](control-a-game.md): stop, restart, undo and move history.
- [Use t3core with React](framework-integration.md).

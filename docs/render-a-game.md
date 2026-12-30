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
  `ultimate` and `vanishing` keep their references together with the board.
  `settings` and `players` are the same objects for the whole game, and
  `timing` changes only with a move, a forfeit, an agreed draw or a restart.
- `subscribe()` notifies after every change, including phase changes without a
  move. Each registration returns its own idempotent unsubscribe function.
- `game.snapshot` is the same object as `getSnapshot()`.

## Snapshot fields

| Field | Contains |
| --- | --- |
| `board` | Frozen row-major cells (see below) |
| `currentPlayer` | `O` or `X`, the player to move. After a win or draw it names the player who would move next, so read the outcome from `gameStatus` and do not prompt for a move. |
| `gameStatus` | `{ status: 'running' }`, a win `{ status: 'win', winner, reason, lines }`, or a draw `{ status: 'draw', reason }` |
| `phase` | Lifecycle state (see below) |
| `canPlay`, `legalMoves` | Whether human input is accepted, and the zero-based legal cell indices |
| `mode`, `variant` | The mode and the variant descriptor |
| `humanSymbol`, `localSymbol` | The human's symbol in singleplayer and the symbol played on this device in a remote game; otherwise `null` |
| `ultimate` | On `ultimate-9x9`, the small board to play in and the result of each; otherwise `null`. See [Small boards](#small-boards) |
| `vanishing` | On the vanishing variants, the cell of each player's symbol that vanishes next; otherwise `null`. See [Vanishing symbols](#vanishing-symbols) |
| `movesCount`, `moves` | Moves in the current position, and the `{ player, position }` list that produced it |
| `canUndo`, `undoTargets` | Undo availability and the positions `undoTo()` can restore; see [Control a game](control-a-game.md) |
| `settings` | The game's `undo`, `pause` and `timing` options, with defaults applied |
| `players` | `{ O, X }`: each AI player's engine, difficulty, custom parameters and seed, or `null` for a human |
| `timing` | With `timing: true`, `{ gameTimeMs, playerTimeMs: { O, X } }` up to the latest move or an early end; otherwise `null`. See [Summarize a game](summarize-a-game.md#measured-time) |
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
`replayBoard()`, or with `replayPosition()` to also show its small boards or
vanishing symbols; see [Move history](control-a-game.md#move-history).

A win lists every line its final move completed, as zero-based indices, for
example `{ status: 'win', winner: 'O', reason: 'line', lines: [[0, 4, 8]] }`. One move can
complete two lines, so highlight `gameStatus.lines.flat()`. On the larger
boards a line has `variant.winLength` cells, and a run longer than that is
reported as each overlapping line it contains; `lines.flat()` still covers it.

A player can also win because the opponent [forfeited](control-a-game.md#end-a-game-early).
Then `lines` is empty and `reason` is `'resignation'`, `'timeout'` or
`'abandonment'`, so tell the players why the game ended:

```js
const { gameStatus } = game.getSnapshot();
if (gameStatus.status === 'win') {
  highlight(gameStatus.lines.flat()); // Nothing after a forfeit.
  if (gameStatus.reason !== 'line') showMessage(`${gameStatus.winner} wins by ${gameStatus.reason}`);
}
```

A draw has the reason `'position'` when the rules ended the game, or
`'agreement'` after `agreeDraw()`.

### Small boards

On `ultimate-9x9`, `variant.smallBoards` is `{ rows: 3, columns: 3 }`, and
`snapshot.ultimate` describes the nine small boards, numbered from 0 to 8 row by row:

| Field | Contains |
| --- | --- |
| `activeBoard` | The small board the next move must go to, or `null` when any open one is allowed: before the first move, after a move that points to a won or full small board, and once the game has finished |
| `boards` | For each small board `'O'` or `'X'` when won, `'draw'` when full without a winner, and `null` while open |

```js
const { board, ultimate, variant, legalMoves } = game.getSnapshot();
if (ultimate !== null && variant.smallBoards !== null) {
  const { rows, columns } = variant.smallBoards;
  const perRow = variant.columns / columns;
  board.forEach((field, index) => {
    const row = Math.floor(index / variant.columns);
    const column = index % variant.columns;
    const smallBoard = Math.floor(row / rows) * perRow + Math.floor(column / columns);
    drawCell(index, {
      symbol: typeof field === 'string' ? field : null,
      wonBy: ultimate.boards[smallBoard], // Draw a large symbol over a won small board.
      playable: legalMoves.includes(index), // Highlight where the next move may go.
    });
  });
}
```

`gameStatus.lines` of a win lists the completed lines of the winning small
boards, usually three lines of three cells, so `lines.flat()` highlights them.

### Vanishing symbols

On a variant with a `variant.markLimit`, `snapshot.vanishing` is `{ O, X }`:
for each player the zero-based cell of the symbol that their next move removes,
or `null` while they have fewer symbols than the limit and once the game has finished.
Fade out the one of the player to move:

```js
const { board, currentPlayer, vanishing } = game.getSnapshot();
const fading = vanishing?.[currentPlayer] ?? null; // null on the other variants.
board.forEach((field, index) => {
  drawCell(index, {
    symbol: typeof field === 'string' ? field : null,
    fading: index === fading, // This symbol vanishes with the current turn.
  });
});
```

The other entry tells which symbol the opponent loses next, which helps players
plan. The snapshot after a move already shows the new symbol without the
vanished one. To animate the removal, read its cell from the `removed` field of
the `move` event.

## Phases

| Phase | Meaning | Modes |
| --- | --- | --- |
| `idle` | Created, on an empty board or after `initialMoves`; not started yet | all |
| `human-turn` | Waiting for `playMove()` | `pvp`, `singleplayer`, `remote` |
| `remote-turn` | Waiting for the opponent's move through `receiveMove()` | `remote` |
| `ai-thinking` | An AI move is being calculated | `singleplayer`, `aivsai` |
| `ai-ready` | Waiting for `step()` or `run()`, or pausing between moves of `run({ moveDelayMs })` | `aivsai` |
| `paused` | Stopped with the position kept; resume with `start()`, `step()` or `run()` | all but `remote` |
| `finished` | Won, by a line or a forfeit, or drawn, by the rules or an agreement; `gameStatus` holds the result | all |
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
| `move` | `{ player, position, removed }` | A move was applied. `removed` is the cell of the symbol that vanished with it, or `null` |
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

# Control a game

Pause, restart, undo and jump through the move history. Each action reports
its outcome as a result; see [Handle results and errors](handle-results-and-errors.md).

## Lifecycle actions

| Method | Behavior |
| --- | --- |
| `start()` | Starts or resumes a human-driven game; in singleplayer it also plays a pending AI turn. Repeating it on an active or finished game succeeds without replaying turns. |
| `playMove(index)` | Plays the current player's move (PvP and singleplayer). |
| `step()` / `run(options?)` | Plays one AI move, or all remaining moves (AI vs AI); `run({ moveDelayMs })` pauses before each move. Neither needs `start()`. |
| `stop()` | Synchronously pauses, cancels pending AI work and keeps the board. Resume with `start()`, `step()` or `run()`. Refused with `disabled` when the game was created with `pause: false`. |
| `restart()` | Cancels pending work and clears the board and history. Human-driven games start again, including an AI opening; AI vs AI returns to `ai-ready`. |
| `undo()` | Synchronously restores the previous decision (see below). Refused with `disabled` when the game was created with `undo: false`. |
| `undoTo(movesCount)` | Synchronously restores any position from `undoTargets` in one step. The current `movesCount` succeeds without changes. |
| `dispose()` | Permanently closes the game: cancels work, releases AI resources and removes listeners. |

Stop, restart and undo keep each AI player's engine and its random sequence;
only `dispose()` releases them. Repeated disposal is safe. After disposal the
last snapshot stays readable and every action is refused with `disposed`.

## Turn off undo or pause

Create a game with `undo: false` or `pause: false` to refuse those actions,
for example in a ranked game. `undo()`, `undoTo()` and `stop()` then return
`{ status: 'rejected', reason: 'disabled' }` without changing or cancelling
anything, and with `undo: false` the snapshot always has `canUndo: false` and
an empty `undoTargets`. Measuring time with `timing: true` requires both; see
[Summarize a game](summarize-a-game.md#choose-undo-pause-and-timing).

## Undo

- PvP and AI vs AI undo one move.
- Singleplayer undoes the last human move together with the AI's reply, so the
  human is to move again. An AI opening alone cannot be undone.
- Undo cancels a pending AI reply, clears an AI error, keeps a pause and never
  starts the AI. Call `start()`, `step()` or `run()` to continue.
- There is no redo: a new move replaces the undone moves.

## Move history

`snapshot.moves` lists the `{ player, position }` moves that produced the
current position, oldest first. The latest move is `moves.at(-1)`. Undone moves
are not listed. Read history from the snapshot rather than collecting `move`
events, because notifications can skip intermediate positions.

`replayBoard(variant, moves.slice(0, n))` builds the board after `n` moves
in the same format as `snapshot.board`, so a history preview or a saved game
needs no knowledge of how empty cells are stored. Pass the snapshot's `variant`,
or the variant ID stored with a saved game. It throws a `RangeError` for
an unknown variant or moves that break the rules, such as a move outside the
small board to play in on `ultimate-9x9`, and a `TypeError` for
malformed moves.

`replayPosition()` takes the same arguments and returns everything a preview
draws besides the cells, with the names and meaning the fields have in a snapshot:

| Field | Contains |
| --- | --- |
| `board` | The board, as from `replayBoard()` |
| `currentPlayer` | The player to move |
| `gameStatus` | Whether the position is running, won, with its `lines`, or drawn |
| `ultimate` | The small boards of `ultimate-9x9`, otherwise `null`; see [Small boards](render-a-game.md#small-boards) |
| `vanishing` | The symbols that vanish next, `null` where symbols stay; see [Vanishing symbols](render-a-game.md#vanishing-symbols) |

```js
import { replayPosition } from 't3core';

const moves = [{ player: 'O', position: 10 }, { player: 'X', position: 30 }];
const { board, ultimate } = replayPosition('ultimate-9x9', moves);
console.log(ultimate.activeBoard); // 0, the top left small board.
console.log(board[30]); // 'X'
```

`snapshot.undoTargets` lists the positions that undo can restore, as ascending
move counts. Its last entry is the `undo()` target. PvP and AI vs AI list every
earlier position; singleplayer lists only positions where the human is to move.

```js
import { replayBoard } from 't3core';

const { moves, movesCount, undoTargets, variant } = game.getSnapshot();
// One entry per restorable position, plus the current one; selecting any calls undoTo:
for (const target of [...undoTargets, movesCount]) {
  const board = replayBoard(variant, moves.slice(0, target));
  addHistoryEntry(target, board, () => game.undoTo(target));
}
```

Each call replays its moves. Rebuild the previews when `moves` changes; the
array keeps its reference until a move, undo or restart, so it works as a
memoization key, for example in React's `useMemo`.

`undoTo()` follows the same rules as `undo()`:

- The current `movesCount` returns success and changes nothing: it cancels no
  pending AI work and publishes no snapshot or event.
- With no restorable position (`undoTargets` is empty), any other target returns
  `no_history`.
- Otherwise, a target that is not listed is refused with `invalid_undo_target`.
- Refusals cancel nothing.

## Concurrency

Only one move calculation runs at a time:

- A `playMove()`, `step()` or `run()` that overlaps another is refused with `busy`.
- `stop()`, `restart()`, a valid undo and `dispose()` take effect immediately.
  The interrupted action resolves as `aborted`, even if an AI provider ignores
  its cancellation signal; a late answer never changes the current game.
  Cancellation cannot interrupt synchronous JavaScript, so a provider that
  computes without yielding finishes that work first.
- A move, step or run called from a subscriber or event handler waits until the
  current move's events have been delivered, then checks the state again.

## Next steps

- [Handle results and errors](handle-results-and-errors.md).
- [Render a game](render-a-game.md): show the history and undo controls.

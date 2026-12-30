# Control a game

Pause, restart, undo, end a game early, resume a saved one and jump through the move history. Each action reports
its outcome as a result; see [Handle results and errors](handle-results-and-errors.md).

## Lifecycle actions

| Method | Behavior |
| --- | --- |
| `start()` | Starts or resumes a human-driven game; in singleplayer it also plays a pending AI turn. Repeating it on an active or finished game succeeds without replaying turns. |
| `playMove(index)` | Plays the current player's move (PvP, singleplayer and the local player of a remote game). |
| `receiveMove(index, moveNumber)` | Applies the opponent's move in a remote game; see [Play over a network](play-over-a-network.md). |
| `step()` / `run(options?)` | Plays one AI move, or all remaining moves (AI vs AI); `run({ moveDelayMs })` pauses before each move. Neither needs `start()`. |
| `stop()` | Synchronously pauses, cancels pending AI work and keeps the board. Resume with `start()`, `step()` or `run()`. Refused with `disabled` when the game was created with `pause: false`. |
| `restart()` | Cancels pending work and clears the board and history. Human-driven games start again, including an AI opening; AI vs AI returns to `ai-ready`. Remote games do not have it. |
| `undo()` | Synchronously restores the previous decision (see below). Refused with `disabled` when the game was created with `undo: false`. |
| `undoTo(movesCount)` | Synchronously restores any position from `undoTargets` in one step. The current `movesCount` succeeds without changes. |
| `forfeit(player, reason?)` | Synchronously ends a PvP, singleplayer or remote game as a loss of `player` (see [below](#end-a-game-early)). |
| `agreeDraw()` | Synchronously ends a PvP or remote game as a draw that the players agreed on. |
| `dispose()` | Permanently closes the game: cancels work, releases AI resources and removes listeners. |

Stop, restart and undo keep each AI player's engine and its random sequence;
only `dispose()` releases them. Repeated disposal is safe. After disposal the
last snapshot stays readable and every action is refused with `disposed`.

## End a game early

`forfeit(player, reason)` ends a PvP, singleplayer or remote game without a completed
line: `player` loses and the opponent wins. AI-vs-AI games do not have it.

```js
import { TicTacToe } from 't3core';

const game = new TicTacToe({ mode: 'pvp' });
game.on('finished', ({ result }) => console.log(result));
await game.start();
await game.playMove(4);
game.forfeit('X'); // X resigns.
// { status: 'win', winner: 'O', reason: 'resignation', lines: [] }
```

| Reason | Use it when |
| --- | --- |
| `'resignation'` (default) | The player gave up |
| `'timeout'` | The player ran out of time |
| `'abandonment'` | The player left the game |

t3core does not detect a timeout or a player who left; your application decides
and reports it. `FORFEIT_REASONS` lists the reasons. Check a player and a reason
from a network message with `isPlayerSymbol()` and `isForfeitReason()` first,
because `forfeit()` throws for values it does not support.

`agreeDraw()` ends a PvP or remote game as `{ status: 'draw', reason: 'agreement' }`. Ask
both players first: t3core records the agreement and does not manage the offer.
A draw by the rules has the reason `'position'`; `DRAW_REASONS` lists both.
Singleplayer has no `agreeDraw()`, because the AI cannot agree.

In a remote game, call either one on both sides. Both actions behave alike:

- They work in either player's turn, while the AI calculates, while the game is
  paused and after an AI failure, also with `pause: false`. They cancel pending
  AI work; the interrupted `playMove()` resolves as `aborted`.
- In singleplayer only the human can `forfeit()`; the AI's symbol throws a `RangeError`.
- Before `start()` they are refused with `not_started`, after a result with `game_finished`.
- They publish one `finished` snapshot and emit `finished`, without `move`.
  The board and the moves stay as they are.
- `undo()` removes the result together with the last decision, as after any
  finished game. `undoTo()` of the current `movesCount` keeps the result.
- A list of moves does not contain the forfeit or agreement, so `replayPosition()` reports
  such a game as running. Store `gameStatus` or the [summary](summarize-a-game.md)
  next to the moves of a saved game.

## Turn off undo or pause

Create a game with `undo: false` or `pause: false` to refuse those actions,
for example in a ranked game. `undo()`, `undoTo()` and `stop()` then return
`{ status: 'rejected', reason: 'disabled' }` without changing or cancelling
anything. A remote game always refuses them. With `undo: false` the snapshot always has `canUndo: false` and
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
| `gameStatus` | Whether the moves lead to a running, won or drawn position; a [forfeit or agreed draw](#end-a-game-early) is not part of the moves |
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

## Save and resume a game

`initialMoves` creates a game from the position after a list of moves. Store
`snapshot.moves` with the variant, and pass both back:

```js
import { TicTacToe } from 't3core';

const { variant, moves } = game.getSnapshot();
const saved = JSON.stringify({ variant: variant.id, moves });

// Later, for example after a reload:
const { variant: savedVariant, moves: initialMoves } = JSON.parse(saved);
const resumed = new TicTacToe({ mode: 'pvp', variant: savedVariant, initialMoves });
render(resumed.getSnapshot()); // The saved position, in the idle phase.
await resumed.start();
```

- Every mode accepts it. The game waits in `idle`: call `start()`, which also
  plays a pending AI turn in singleplayer, or `step()` or `run()` in AI vs AI.
- The moves emit no events and count as history: `undo()` and `undoTo()` can
  take them back, also before the start, which keeps the game `idle`.
- When the moves finish the game, its phase is `finished` from the beginning
  and no `finished` event follows.
- `restart()` begins a new game on an empty board.
- The list must be a legal game of the variant. The constructor throws the same
  errors as `replayBoard()`, so catch them when the data comes from outside.
- It cannot be combined with `timing: true`, because the time spent on those
  moves is unknown; the constructor throws a `TypeError`.
- A list of moves holds neither a forfeit nor an agreed draw. Store the
  result of such a game and do not resume it.
- The game settings and the AI configuration are not part of the moves; store
  and pass them as well. A seeded AI starts its random sequence again.

An existing game cannot load moves. To bring it to another position, for
example after a lost connection, dispose of it, create a new one and subscribe again.

## Concurrency

Only one move calculation runs at a time:

- A `playMove()`, `step()` or `run()` that overlaps another is refused with `busy`.
- `stop()`, `restart()`, `forfeit()`, `agreeDraw()`, a valid undo and `dispose()` take effect immediately.
  The interrupted action resolves as `aborted`, even if an AI provider ignores
  its cancellation signal; a late answer never changes the current game.
  Cancellation cannot interrupt synchronous JavaScript, so a provider that
  computes without yielding finishes that work first.
- A move, step or run called from a subscriber or event handler waits until the
  current move's events have been delivered, then checks the state again.

## Next steps

- [Handle results and errors](handle-results-and-errors.md).
- [Render a game](render-a-game.md): show the history and undo controls.

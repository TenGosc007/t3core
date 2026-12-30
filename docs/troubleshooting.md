# Troubleshooting

Common problems when integrating t3core, with their cause and fix.

## `Game`, `GameEvent` or `savePlayerMove` is missing

These are the 1.x API. Version 2.0 replaces them with the `TicTacToe` facade;
follow [Migrating to 2.0](v2-migration.md). Check the installed version with
`npm ls t3core`.

## Installation fails with `The engine "node" is incompatible`

t3core 2.0 and newer declare Node.js 18 or newer in `engines.node`. Yarn Classic refuses
to install a package whose engine does not match, and npm warns with
`EBADENGINE`. Check `node --version` and upgrade Node.js; 1.x supported
Node.js 16.

## TypeScript errors in t3core's declarations

The declarations use `NoInfer` and const generics, which need TypeScript 5.4 or
newer. Upgrade TypeScript in the consuming project.

## Nothing is rendered until the first move

`subscribe()` does not call you when you register. Render once from
`getSnapshot()` right after subscribing.

## `playMove()` is refused with `not_started`

Human-driven games start in the `idle` phase. Call `start()` once before the
first move; it also plays an AI opening when the human is `X`.

## A move is refused with `busy`

Another move is still in progress. In singleplayer, `playMove()` resolves only
after the AI reply, and moves are refused while the phase is `ai-thinking`.
Disable input unless `snapshot.canPlay` is true.

## Clicking an empty cell selects the wrong field, or nothing

An empty cell holds its one-based label, `index + 1`. Actions use the
zero-based index. Test emptiness with `typeof field === 'number'` and pass the
array index, not the label, to `playMove()`.

## The "AI is thinking" indicator flickers

Built-in moves usually finish within a frame, or a few frames on the larger boards. Show the indicator only after
a short delay; see [Render a game](render-a-game.md#showing-that-the-ai-is-thinking).

## Undo does nothing after the AI's opening move

In singleplayer, undo returns to a position where the human is to move. An AI
opening alone has no such position, so `undo()` reports `no_history`. Use
`restart()` to replay the opening.

## `undoTo()` is refused with `invalid_undo_target`

Only the move counts listed in `snapshot.undoTargets`, and the current
`movesCount`, are accepted. In singleplayer the list holds only positions where
the human is to move. Build history controls from `undoTargets` and `movesCount`.

## `stop()`, `undo()` or `undoTo()` is refused with `disabled`

The game is remote, or was created with `pause: false` or `undo: false`, for example because
it measures time with `timing: true`. These options are fixed for the game;
create a new game to change them. A component that calls `stop()` when it is
hidden leaves such a game running. See
[Summarize a game](summarize-a-game.md#choose-undo-pause-and-timing).

## `Option initialMoves requires timing: false`

A timed game cannot start from saved moves, because the time spent on them is
unknown and its result would be wrong. Resume the game without `timing`, or
start a new timed one. See
[Save and resume a game](control-a-game.md#save-and-resume-a-game).

## `playMove()` is refused with `wrong_turn`

The game is in `remote` mode and the opponent is to move. Enable input only while
`snapshot.canPlay` is true, and pass the opponent's moves to `receiveMove()`.

## `receiveMove()` is refused with `move_gap` or `move_conflict`

The two sides no longer have the same moves: messages were lost, or one side
resumed an older position. See
[Reconnect and resynchronize](play-over-a-network.md#reconnect-and-resynchronize).

## A win has no winning line

The opponent forfeited: `gameStatus.reason` is `'resignation'`, `'timeout'` or
`'abandonment'`, and `lines` is empty. Read the winner from `gameStatus.winner`,
not from the lines. A saved list of moves does not contain the forfeit, so
`replayPosition()` reports the game as running; store the result as well. See
[End a game early](control-a-game.md#end-a-game-early).

## `summarizeGame()` returns `null`

The position is still running: the game has not ended, or `undo()` reopened it.
Call it from the `finished` event or when `gameStatus.status` is not `'running'`.

## The Rust engine fails with `ai_initialization_failed`

The page blocks WebAssembly, usually with a Content Security Policy. Add
`'wasm-unsafe-eval'` to `script-src`, or use the built-in `alphabeta`. See
[Use the Rust engine](rust-engines.md#content-security-policy).

## The game stops accepting moves after an AI failure

The session is in the `error` phase. Call `undo()` to return to an earlier
position, or `restart()`; after a failed AI opening, or in a game created with
`undo: false`, only `restart()` helps. See
[Handle results and errors](handle-results-and-errors.md#ai-failures).

## A move on an empty cell is refused with `wrong_small_board` or `small_board_closed`

On `ultimate-9x9` the previous move names the small board to play in; a cell
elsewhere is refused with `wrong_small_board`. When the player may choose the
board, a won one is still closed, even when it has empty cells, and is refused
with `small_board_closed`. Before 5.0 both were `illegal_move`. Accept input only on
`snapshot.legalMoves`, and highlight `snapshot.ultimate.activeBoard`; see
[Render a game](render-a-game.md#small-boards).

## A cell is refused with `already_selected` although its symbol is vanishing

On the vanishing variants the oldest symbol leaves the board with the move, not
before it, so its cell is taken until the turn is over. Accept input only on
`snapshot.legalMoves`, and fade out `snapshot.vanishing[currentPlayer]`; see
[Render a game](render-a-game.md#vanishing-symbols).

## A game with vanishing symbols ends in a draw although cells are empty

The same position occurred for the third time, which is a draw on the vanishing
variants because their board never fills up. A position is the same when the
symbols, their order of placement and the player to move are the same; see
[Vanishing symbols](game-modes.md#vanishing-symbols).

## An uncaught error comes from my subscriber or event handler

Callback exceptions are reported as uncaught errors instead of reaching the
action that triggered them, and the game keeps running. The stack trace points
to your callback; fix it or catch errors inside it. See
[Handle results and errors](handle-results-and-errors.md#exceptions-in-your-callbacks).

## The same seed gives different moves after `restart()`

`restart()` continues each engine's random sequence. Create a new game with the
same seed to replay from the beginning.

## The constructor throws

Configuration is validated synchronously. `TypeError` generally means a wrong
option shape or type, and `RangeError` an unsupported value such as an unknown
mode, variant or engine. Some unsupported values throw `TypeError` instead, for
example an unknown difficulty; see the
[full classification](handle-results-and-errors.md#configuration-errors).
Validate untrusted values with the type guards; see
[Build a setup screen](build-a-setup-screen.md#validate-saved-or-typed-values).

## A game keeps playing or leaks listeners after its view is gone

Call `dispose()` when the board is removed for good, and call the function
returned by `subscribe()` for each subscription. In React, follow
[Use t3core with React](framework-integration.md).

## Reporting a problem

Open a [bug report](https://github.com/TenGosc007/t3core/issues/new/choose) with
the installed t3core version, your runtime, a minimal reproduction and the
expected and actual behavior. Report vulnerabilities privately, as described in
the [security policy](https://github.com/TenGosc007/t3core/blob/main/SECURITY.md).

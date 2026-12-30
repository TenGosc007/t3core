# t3core

> Framework-independent TypeScript engine for Tic Tac Toe. One `TicTacToe`
> facade runs PvP, human vs AI, AI vs AI and remote games and publishes frozen
> snapshots of their state.

This index describes t3core {{version}}; every link points to the documentation
of that version. Rules that apply to all code using the package:

- Import from `t3core`, and the engines written in Rust from `t3core/rust`. Source paths and internal modules are not supported imports.
- `new TicTacToe({ mode })` takes `pvp`, `singleplayer`, `aivsai` or `remote`. Invalid
  configuration throws `TypeError` or `RangeError` at construction.
- In `pvp` and `singleplayer` games call `start()`, then `playMove(index)`.
  `aivsai` games have `step()` and `run()` instead, and need no `start()`.
- `remote` games need `localSymbol`. Pass the opponent's moves to
  `receiveMove(index, moveNumber)`; they have no `restart()`, undo or pause.
- Moves use zero-based, row-major cell indices, and `O` always opens the game.
- An empty cell is not always a legal move, and an occupied cell can be about to
  empty. Enable input for `snapshot.legalMoves` while `snapshot.canPlay` is true.
- Actions resolve to a result whose `status` is `success`, `rejected`,
  `aborted` or `error`. Refusals and AI failures are results, not exceptions;
  only invalid `run()` options reject the promise.
- `getSnapshot()` returns frozen state. `subscribe()` calls you after every
  change, not at registration, so render once yourself.
- Exceptions thrown by subscribers and event handlers do not reach the action;
  they are rethrown in a microtask and surface as uncaught errors.
- A win can have no line: after `forfeit()`, `gameStatus.lines` is empty and `gameStatus.reason` says why. A draw has a `reason` too.
- `dispose()` cancels pending AI work and removes listeners; later actions are refused.

{{sections}}

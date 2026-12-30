# Handle results and errors

t3core has three error channels. Treat them differently:

| Channel | Examples | How you see it |
| --- | --- | --- |
| Action results | An occupied cell, a busy game, an AI failure | The returned result: `rejected`, `aborted` or `error` |
| Invalid configuration | An unknown mode, variant, engine or option | The constructor or query throws `TypeError` or `RangeError` |
| Callback and cleanup errors | An exception in your subscriber or event handler, or in a custom provider's `dispose()` | Reported as an uncaught exception; the action continues |

## Action results

Every action returns a result with a `status`:

```js
const result = await game.playMove(4);
switch (result.status) {
  case 'success': break; // value is undefined; run() returns the final result.
  case 'rejected': console.log(result.reason); break; // For example 'already_selected'.
  case 'aborted': break; // stop, restart, undo, forfeit, agreeDraw or dispose superseded this action.
  case 'error': console.error(result.error.code, result.error.message); break; // AI failure.
}
```

| Method | Return type | Possible refusal reasons |
| --- | --- | --- |
| `start()` | `Promise<StartResult>` | `busy`, `session_error`, `disposed` |
| `playMove(index)` | `Promise<PlayMoveResult>` | `not_started`, `paused`, `game_finished`, `busy`, `invalid_index`, `already_selected`, `wrong_small_board`, `small_board_closed`, `wrong_turn` (remote), `session_error`, `disposed` |
| `receiveMove(index, moveNumber)` | `Promise<ReceiveMoveResult>` | `not_started`, `game_finished`, `busy`, `invalid_index`, `already_selected`, `wrong_small_board`, `small_board_closed`, `wrong_turn`, `duplicate_move`, `move_conflict`, `move_gap`, `invalid_move_number`, `session_error`, `disposed` |
| `step()` | `Promise<StepResult>` | `game_finished`, `busy`, `session_error`, `disposed` |
| `run()` | `Promise<RunResult>` | `busy`, `session_error`, `disposed` |
| `restart()` | `Promise<RestartResult>` | `disposed` |
| `stop()` | `StopResult` | `disabled`, `disposed` |
| `undo()` | `UndoResult` | `no_history`, `disabled`, `disposed` |
| `undoTo(movesCount)` | `UndoToResult` | `no_history`, `invalid_undo_target`, `disabled`, `disposed` |
| `forfeit(player, reason?)` | `ForfeitResult` | `not_started`, `game_finished`, `disposed` |
| `agreeDraw()` | `AgreeDrawResult` | `not_started`, `game_finished`, `disposed` |
| `dispose()` | `void` | None; repeated disposal is safe |

- Success carries `value: undefined`, except `run()`, whose value is the win or
  draw. Repeating `run()` after the game has ended returns the same result
  without notifications.
- A refusal changes nothing and does not enter the error phase. Use
  `isRejectionReason()` to validate a stored reason.
- [Play over a network](play-over-a-network.md#handle-received-moves) explains
  the refusals of `receiveMove()`.
- `wrong_small_board` and `small_board_closed` occur only on `ultimate-9x9`. With
  the first, the player must play in the small board `snapshot.ultimate.activeBoard`;
  with the second, in any small board that is not won yet.
- `disabled` means a remote game, or a game created with `pause: false` (for `stop()`) or
  `undo: false` (for undo); see [Control a game](control-a-game.md#turn-off-undo-or-pause).
  A disposed game reports `disposed` instead.
- `stop()`, `undo()`, `forfeit()` and `agreeDraw()` can report `aborted` when a callback they trigger starts
  newer work; none of them runs the AI or returns an AI error.

## AI failures

When an AI calculation fails, the action returns `{ status: 'error', error }`
and the snapshot enters the `error` phase with the same `error`. The error is
plain, serializable data with a `code` and a `message`:

| Code | Cause |
| --- | --- |
| `ai_failed` | The engine threw or rejected, including an `AIProviderError` with another code |
| `illegal_ai_move` | The engine returned an illegal move |
| `ai_initialization_failed` / `ai_timeout` | A provider reported these through `AIProviderError` |

The `message` is the thrown error's message, or the thrown string. When neither
is a nonempty string, it is `AI strategy failed.`. `ENGINE_ERROR_CODES` lists
every code; use `isEngineErrorCode()` to validate a stored or received code.

The error phase blocks new moves. Call `undo()` or `undoTo()` to return to an
earlier position, which clears the error, or `restart()`. When the AI fails on
its opening move (for example with `humanSymbol: 'X'`), there is no position to
return to: undo returns `no_history` and the error stays, so call `restart()`.
In a game created with `undo: false`, undo returns `disabled` and only
`restart()` recovers.
Built-in engines do not fail on valid positions; these codes matter mostly for
[custom providers](ai-providers.md).

## Configuration errors

The constructor, `getCapabilities()` and `getVariants()` validate their input
synchronously and throw. `run()` validates its options the same way, but as an
async method it returns a rejected promise. `forfeit()` throws for an unsupported
player or reason:

- `TypeError` for a wrong shape or type: unknown options, a missing mode, a
  mode, variant, engine or human symbol that is not a string, a missing
  `localSymbol` or `undo: true` or `pause: true` in a remote game, a non-object AI
  configuration, an unsupported difficulty, a non-finite seed, malformed
  custom parameters or provider metadata, duplicate engine IDs, an `undo`,
  `pause` or `timing` option that is not a boolean, `timing: true` without
  `undo: false` and `pause: false`, a forfeiting player or reason that is not a string,
  an `initialMoves` that is not an array of `{ player, position }` moves or is
  combined with `timing: true`.
- `RangeError` for an unsupported value: an unknown mode, variant or engine, a
  human or local symbol other than `O`/`X`, a custom parameter outside its range, a move
  in `initialMoves` that breaks the rules, a `moveDelayMs` outside
  0–2147483647, an unknown forfeit reason, a forfeiting player other than
  `O`/`X` or, in singleplayer, the AI's symbol.

Messages name the rejected value, for example `Unsupported game mode: solo`.

Validate untrusted values with the type guards before construction; see
[Build a setup screen](build-a-setup-screen.md#validate-saved-or-typed-values).

## Exceptions in your callbacks

An exception thrown by a subscriber or event handler does not reach the action
that triggered it. The game catches it, calls the remaining subscribers and
handlers, finishes the action and returns its usual result. It then rethrows
the exception in a microtask, so it surfaces as uncaught: in the browser it is
logged and dispatched as a `window` `error` event; in Node it emits
`uncaughtException`, which ends the process unless a handler is installed.
Vitest reports it as an unhandled error. Fix the callback, or catch errors
inside it when you can handle them.

`dispose()` never throws. It removes every listener and disposes every AI
player, and reports exceptions from subscribers and from a custom provider's
own `dispose()` the same way.

## Next steps

- [Troubleshooting](troubleshooting.md): common refusals and their causes.
- [AI providers](ai-providers.md#calculation-cancellation-and-ownership): failures and cleanup in custom engines.

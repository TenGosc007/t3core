# Migrating to 2.0

t3core 2.0 replaces the 1.x `Game` class with the `TicTacToe` facade. One
instance runs a whole game: turns, AI players, history and lifecycle. Actions
return results instead of status strings, and observers read one frozen
snapshot. 1.x is no longer supported after 2.0.0.

If you used a 2.0.0 prerelease, see
[Upgrading from a 2.0.0 prerelease](#upgrading-from-a-200-prerelease).

## At a glance

```js
// 1.x
import { Game, GameEvent } from 't3core';

const game = new Game();
game.on(GameEvent.STATE_CHANGE, ({ board, currentPlayer, gameStatus }) => render(board));
const status = game.savePlayerMove(4); // 'success', 'already_selected', ...
game.backToMove(0);
game.reset();

// 2.0
import { TicTacToe } from 't3core';

const game = new TicTacToe({ mode: 'pvp' });
const unsubscribe = game.subscribe(() => render(game.getSnapshot().board));
render(game.getSnapshot().board); // subscribe() does not notify on registration.
await game.start();
const result = await game.playMove(4); // { status: 'success', value: undefined } or a refusal
game.undoTo(0);
await game.restart();
// When the board is removed: unsubscribe(); game.dispose();
```

## Requirements

2.0 requires Node.js 18 or newer; 1.x supported Node.js 16. Yarn Classic
refuses to install t3core 2.0 on older Node.js versions. TypeScript projects
need TypeScript 5.4 or newer.

## API mapping

| 1.x | 2.0 |
| --- | --- |
| `new Game()`, `new Game({ variant })` | `new TicTacToe({ mode: 'pvp', variant? })`, then `await start()` |
| `GameVariant.CLASSIC_3X3`, `GameVariantType` | The string `'classic-3x3'`; `VARIANT_IDS`, `isVariantId()` and the `VariantId` type |
| `savePlayerMove(index)` returning `PlayerMoveStatus` | `await playMove(index)` returning an action result |
| `backToMove(index)` returning `BackToMoveStatus` | `undoTo(movesCount)` or `undo()`; see [History](#history) |
| `reset()` | `await restart()` |
| `on(GameEvent.STATE_CHANGE, handler)` | `subscribe(callback)`, then read `getSnapshot()` |
| `on(GameEvent.PLAYER_MOVE, handler)` | `on('move', ({ player, position }) => ...)` |
| `off(event, handler)` | `off('move', handler)` for events; the function returned by `subscribe()` for state changes |
| `GameEvent.RESET` | `subscribe()` notifies on restart |
| `snapshot`, `GameEventPayload` | `getSnapshot()` or `snapshot`, a full `SessionSnapshot` |
| `board`, `currentPlayer`, `gameStatus`, `movesCount` | Same accessors on the instance |
| `isFieldSelectedByIndex(index)` | `typeof game.board[index] === 'string'`, or `snapshot.legalMoves` |
| `DEFAULT_GAME_SYMBOLS` | `PLAYER_SYMBOLS` (`['O', 'X']`) |
| `PlayerMoveStatus`, `BackToMoveStatus`, `BackToMoveStatusType` | `result.status` and `result.reason`; `REJECTION_REASONS` lists every reason |
| `IGame`, `IBoard`, `GameOptions`, `GameEventMap`, `PlayerSymbols` | `TicTacToeOptions`, the instance types such as `PvPInstance`, and `SessionSnapshot` |
| Deprecated 1.x members: `savePlayerSelection`, `getBoard`, `isFieldSelected`, `getFieldByNumber`, `setFieldByNumber`, `boardSize` | Removed; use the replacements above |

Import from `t3core` only. Source paths and internal modules are not
supported imports.

## Creating and starting a game

`new TicTacToe(options)` needs a `mode`: `pvp` for two people, `singleplayer`
for a human against the AI, `aivsai` for two AI players. Construction makes no
moves and validates the options synchronously: unknown options or values throw
`TypeError` or `RangeError`.

A human-driven game starts in the `idle` phase. Call `start()` once before the
first move; `playMove()` before that is refused with `not_started`. See
[Play in each mode](game-modes.md).

## Moves and results

`playMove()` is asynchronous and resolves to a result:

```js
const result = await game.playMove(index);
if (result.status === 'rejected') console.log(result.reason);
```

| 1.x `PlayerMoveStatus` | 2.0 result |
| --- | --- |
| `success` | `{ status: 'success', value: undefined }` |
| `already_selected`, `invalid_index` | `{ status: 'rejected', reason }` with the same reason |
| `game_not_running` | `rejected` with `not_started`, `paused` or `game_finished` |

New refusals are `busy` (another move is in progress), `illegal_move`,
`session_error` and `disposed`. Results with `aborted` or `error` come from AI
games; see [Handle results and errors](handle-results-and-errors.md).

## Observing state

`subscribe(callback)` replaces `STATE_CHANGE`. The callback receives no
payload: read `getSnapshot()` inside it. Registration does not call it, so
render once yourself. It notifies for every change, including phase changes
without a move, and returns its own unsubscribe function.

The snapshot keeps `board`, `currentPlayer` and `gameStatus` and adds the
phase, `canPlay`, `legalMoves`, `moves`, `undoTargets`, the variant and the AI
error. It is frozen and keeps its reference until the state changes, so it
works directly with React's `useSyncExternalStore`. See
[Render a game](render-a-game.md).

- `PlayerSymbol` is now `'O' | 'X'`, and `O` always starts.
- A win result adds `lines`, the winning lines as zero-based indices.
- Empty cells still hold their one-based label; actions use zero-based indices.
- `movesCount` counts the moves in the current position, so it drops after undo.

## History

`backToMove(index)` and its history index map to `undoTo(movesCount)`, where
`movesCount` is the number of moves in the position to restore (`0` is the
empty board). `undoTo()` accepts the move counts in `snapshot.undoTargets` and
the current `movesCount`; `undo()` restores the previous decision.

| 1.x `BackToMoveStatus` | 2.0 `undoTo()` result |
| --- | --- |
| `success` | `{ status: 'success', value: undefined }` |
| `invalid_history_index` | `rejected` with `invalid_undo_target`, or `no_history` when there is nothing to undo |

- There is no redo. 1.x could return to a later position until the next move;
  2.0 restores earlier positions only.
- `snapshot.moves` lists the moves that produced the current position.
- In singleplayer, undo returns to positions where the human is to move.

See [Control a game](control-a-game.md#move-history).

## Restart and cleanup

`restart()` replaces `reset()`. It clears the board and history and starts the
next game at once, including an AI opening, so you do not call `start()` again.
`stop()` pauses without clearing the board. Call `dispose()` when the game is
removed for good; it cancels AI work and removes listeners.

## New in 2.0

- Human vs AI and AI vs AI, with alpha-beta difficulty presets, custom search
  parameters and seeds: [Configure the AI](configure-the-ai.md).
- Lists and guards for setup screens: [Build a setup screen](build-a-setup-screen.md).
- Your own AI engines: [AI providers](ai-providers.md).
- React integration: [Use t3core with React](framework-integration.md).

## Upgrading from a 2.0.0 prerelease

Changes between the 2.0.0 prereleases on the `next` tag. Each item names the
prerelease that introduced it.

### From 2.0.0-canary.3

- `engines.node` is `>=18.0.0` instead of `>=16.0.0`. Yarn Classic refuses to
  install on Node.js 16.
- `undoTo(snapshot.movesCount)` returns success without changes or
  notifications. It used to be refused with `invalid_undo_target` (or
  `no_history`); remove any special case for the current position.
- `run({ moveDelayMs })` pauses before each AI-vs-AI move, in the `ai-ready`
  phase. Invalid options reject with `TypeError` or `RangeError`. New type `RunOptions`.
- An `AIProviderError` keeps its code when the provider loads the other build of
  t3core (CommonJS or ES module); it used to become `ai_failed`. A code other
  than `ai_initialization_failed` or `ai_timeout` now reports `ai_failed`
  instead of passing through. A string rejection becomes the error message,
  and an empty message becomes `AI strategy failed.`.
- Exceptions from subscribers and event handlers no longer reach the action
  that triggered them. The remaining callbacks still run, the action returns
  its usual result, and the exception is rethrown in a microtask as an uncaught
  error; in Node it ends the process unless an `uncaughtException` handler is
  installed. `dispose()` never throws; subscriber and provider cleanup
  exceptions are reported the same way. Move `try`/`catch` from around actions
  into the callbacks whose errors you handle.
- `ENGINE_ERROR_CODES` and `isEngineErrorCode()` list and check AI failure
  codes; the new type `EngineErrorCode` names `EngineError['code']`.
- A missing or non-string `mode`, and a non-string `humanSymbol`, throw
  `TypeError` instead of `RangeError`. A non-string `engine` reports
  `AI engine must be a string identifier.` instead of
  `No default AI engine for this variant.`. Validation messages name the
  rejected mode, human symbol and difficulty.

### From 2.0.0-canary.2

- **Stronger default AI.** Alpha-beta has four presets: `easy`, `normal`,
  `hard`, `expert`. `normal`, the default, now searches two plies with about
  15% random moves and blocks immediate threats; the old `normal` is `easy`.
  Pass `difficulty: 'easy'` to keep the previous strength. Seeded `normal`
  sequences change, and the alpha-beta provider `version` is `2.0.0`.
- `difficulty: 'custom'` with `custom: { maxDepth?, mistakeRate? }`
  (`AlphaBetaCustomOptions`). `custom` is a reserved difficulty name: provider
  metadata that lists it throws `TypeError`, and providers with
  `customParameters` reserve the `custom` option.
- Capabilities entries are typed `AIEngineCapabilities` and add `acceptsSeed`
  and `customParameters`. New types `AIParameterSpec` and `AICustomParameters`.
- `TicTacToe.getVariants({ mode })`, with the types `VariantsOptions` and `SelectableVariant`.
- Runtime lists and guards: `SESSION_MODES`, `VARIANT_IDS`, `PLAYER_SYMBOLS`,
  `AI_DIFFICULTIES` with `isSessionMode()`, `isVariantId()`, `isPlayerSymbol()`
  and `isAIDifficulty()`; the `AIDifficulty` type.
- `aiPlayers` is optional for `aivsai` and defaults to two `normal` alpha-beta players.

### From 2.0.0-canary.1

- A win result adds `lines`. Add it where you construct win results, for
  example in test doubles.
- `undoTo(movesCount)`, `snapshot.moves` and `snapshot.undoTargets`. The new
  refusal `invalid_undo_target` extends `RejectionReason`.
- `HumanOptions` and `HumanInstance` for games that are PvP or singleplayer.
- `SESSION_PHASES` and `REJECTION_REASONS` with `isSessionPhase()` and `isRejectionReason()`.
- `move` event payload fields are `readonly`.

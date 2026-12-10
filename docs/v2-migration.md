# V2 migration

V2 is published as prereleases on the npm `next` tag (`npm install t3core@next`);
`latest` still installs 1.x. V2 changes session observation, lifecycle and action
results, and adds shared rule validation, provider configuration, capability
discovery and cooperative cancellation. It also consolidates exports and removes
transitional session reset. Changes between v2 prereleases are listed in
[Changes since 2.0.0-canary.3](#changes-since-200-canary3),
[Changes since 2.0.0-canary.2](#changes-since-200-canary2) and
[Changes since 2.0.0-canary.1](#changes-since-200-canary1).

## Public entry point

V2 deliberately reduces runtime exports to `TicTacToe`, `AIProviderError` and
frozen session enumerations with their type guards. All other root exports are types. This is a major-version migration.

| Removed consumer API | Replacement |
| --- | --- |
| `Game`, `PvPGame`, `SinglePlayerGame`, `AIGame` | `new TicTacToe({ mode, ... })` |
| `GameVariant.CLASSIC_3X3`, `AIDifficulty.HARD` | `'classic-3x3'`, `'hard'` configuration strings |
| `AlphaBetaStrategy`, `RandomStrategy` | `ai: { engine: 'alphabeta' \| 'random', ... }`, or separate `aiPlayers` entries |
| `getBestMove`, `AIOptions`, `AIMoveResult`, `MoveStrategy`, `MoveContext`, `GameView` | Facade-owned AI turns; custom selection through `AIProvider` / `AIStrategy` |
| `GameEvent.STATE_CHANGE`, `GameEventPayload`, `GameEventMap` | Bound `subscribe()` and full `getSnapshot()` |
| `PlayerMoveStatus`, `BackToMoveStatus`, `BackToMoveStatusType` | Typed action results; use `playMove()` / `undo()` rather than domain mutation |
| `IGame`, `IBoard`, `GameOptions`, `GameVariantType`, `PlayerSymbols`, `GameSession` | Mode-specific options/instances, `BoardSnapshot`, `PlayerSymbol`, `VariantId` |
| `DEFAULT_GAME_SYMBOLS` | Fixed `'O'` / `'X'`; read `currentPlayer` and `humanSymbol` |
| `backToMove(index)` | `undoTo(movesCount)` with a value from `snapshot.undoTargets`, or `undo()` for the previous decision; `snapshot.moves` lists the history. Redo is not available |
| Session/facade `reset()` | `await restart()` for a new game; `stop()` for pause |

`PlayerSymbol`, `BoardField`, `BoardSnapshot` and `GameStatus` now reference the
same immutable O/X contracts used by snapshots and providers. Custom TypeScript
code accepting arbitrary string symbols must narrow to O/X. Constructor runtime
validation also rejects unsupported symbols. Configuration, instance, snapshot,
event, action result and provider types remain root type exports; see
[src/index.ts](https://github.com/TenGosc007/t3core/blob/main/src/index.ts) for the complete list.

```js
// Before: compose a domain game, strategy and session yourself.
const session = new SinglePlayerGame({
  game: new Game(),
  strategy: new AlphaBetaStrategy({ difficulty: AIDifficulty.HARD }),
  humanSymbol: 'O', aiSymbol: 'X',
});

// After: the facade owns construction, AI and resources.
const game = new TicTacToe({
  mode: 'singleplayer', humanSymbol: 'O',
  ai: { engine: 'alphabeta', difficulty: 'hard' },
});
```

Import only from `t3core`. There is no legacy or source subpath and no
`t3core/react` entry yet. The constructor returns a mode-specific facade with
only that mode's actions; use `mode` rather than `instanceof` or constructor
identity. Existing low-level modules remain internal to preserve rule/search
separation and their regression coverage; they are not an alternative public API.

## Session snapshots

`TicTacToe.snapshot`, direct session `snapshot`, and the new stable, bound
`getSnapshot()` return a full `SessionSnapshot`, rather than the underlying
`GameEventPayload`. Facade instances narrow this to `SnapshotFor<Mode>`.

Existing reads of `board`, `currentPlayer` and `gameStatus` continue to work.
Use `phase === 'ai-thinking'` for progress, `canPlay` for human input, and
`legalMoves` for legal indices. The variant descriptor supplies dimensions and
win length; constructor selection remains the string `classic-3x3`.
Session `movesCount` counts moves in the current position, rather than retained
future history. `canUndo` indicates whether `undo()` can restore a move/decision.
This also works when a direct session receives a pre-populated Game before start.

Snapshots, boards, legal moves, variant metadata, results and errors are frozen.
Repeated reads return the same object until a change. Phase changes preserve
the board and legal-moves references. Retain an old snapshot safely as a value;
do not mutate it.

## Observation and events

Replace an application-owned snapshot wrapper with `game.getSnapshot`.
`subscribe(callback)` remains bound and returns independent, idempotent cleanup
for each registration. It now notifies for phase changes as well as moves/restart:

- Human-driven `start()` publishes `human-turn`, or `ai-thinking` if AI opens.
- A human move publishes its board and `ai-thinking` together; the AI reply
  publishes `human-turn` or `finished`.
- AI-vs-AI `step()` publishes `ai-thinking`, then `ai-ready` or `finished`.
  `run()` stays in `ai-thinking` between moves and publishes `finished` once.
- Current AI failures publish `error` with a plain `{ code, message }`.

Registration does not invoke the callback; perform an initial render explicitly.
There is no one-notification-per-move guarantee. A snapshot is committed before
its subscribers and corresponding session events run. Session event payloads
remain unchanged. Rejected moves and overlapping busy calls do not notify.

Callbacks run synchronously and can unsubscribe, stop or restart. A nested state change
supersedes the remaining notification delivery for the old snapshot. A move,
step, run or start requested from a ready-state callback waits until the old
operation has delivered its `move`/`turn` events. The deferred action then
validates the current state and returns its own result: `success`, `rejected`,
`error` or `aborted`. If restart, stop, a valid undo or disposal invalidates the
operation before the deferred action resumes, the deferred action returns
`aborted`. Only the owning operation releases its lock. Restart also invalidates
late AI results and rejections.

Application callback exceptions propagate without rollback. If a callback
interrupts an AI turn before completion, the session publishes `paused` instead
of leaving a permanent thinking indicator; resume with start/step/run or restart.
This also applies when a low-level Game callback interrupts a session move.

The domain Game and direct session constructors are now internal. Consumer
mutations go through the facade, which owns coherent snapshot publication.
Read position changes through `subscribe`, rather than a domain `STATE_CHANGE`
listener. Gameplay effects can keep using the facade’s `on`/`off` events.

## Lifecycle

Replace a new-game sequence of `reset(); await start()` with one
`await restart()`. PvP/singleplayer start automatically, including an AI opening.
AI-vs-AI returns to `ai-ready` without resuming a previous autoplay loop.

Repeated `start()` on an active/finished session succeeds without notifications
or repeated opening events. While another action owns the lock it returns a
`busy` refusal. `stop()` cancels active work, preserves the board and publishes
`paused`. Resume via `start()` or AI-vs-AI `step()` / `run()`.
Stop before start, while already paused, after completion or in the error phase
is a successful no-op; it cannot clear a failure and bypass error recovery.

`undo()` restores one move in PvP/AI-vs-AI. Single-player restores the position
before the last human decision, including any subsequent AI reply. A lone AI
opening is preserved. A valid undo cancels pending work and clears error state.
It restores a human turn or `ai-ready`, preserves an existing pause, and does
not emit new-move/turn events or start AI. A `no_history` refusal leaves pending
work in place, including any deferred action.

`dispose()` cancels work, publishes one final frozen `disposed` snapshot,
removes subscriptions and gameplay listeners, and permanently closes the session.
It preserves the board, result and error. Repeated disposal is safe. New
subscriptions after disposal return inert cleanup functions; actions refuse with
`disposed`. A callback can dispose safely during another notification.
Subscriber exceptions still propagate, but disposal always removes listeners.

`reset(): void` is removed from sessions and the facade. Replace it with
`await restart()` for a new game, or `stop()` when cleaning up a reusable view.
Restart starts human-driven games immediately, so it is not a drop-in alias
for the former reset-to-idle method.

## Action results

| Before | Replacement |
| --- | --- |
| `{ status: 'success' }` | `{ status: 'success', value: undefined }` |
| `{ status: 'busy' }`, `invalid_index`, `already_selected` | `{ status: 'rejected', reason: ... }` |
| `game_not_running` before start / during pause / after finish | `rejected` with `not_started` / `paused` / `game_finished` |
| `run(): { status: 'completed', result }` | `{ status: 'success', value: result }`; result is a win or draw |
| A rejected Promise for an AI failure | `{ status: 'error', error: { code, message } }` plus the error snapshot |
| `{ status: 'aborted' }` | Same shape, also used for stop/restart/undo/dispose |

Each method's return type narrows its refusal reasons and success value.
`stop` and `undo` are synchronous; other actions return promises; `dispose`
returns void. Check `status` before reading `reason`, `error` or `value`.
Do not rely on `.catch()` to handle AI errors now. Constructor and application
callback exceptions still throw and remain separate from ordinary action results.
The error phase blocks start/playMove/step/run with `session_error` until
restart or a valid undo clears the failure.

Cancellation settles an old action as `aborted` without waiting for an unresolved
strategy promise. Late success, illegal indices and rejections are ignored;
they cannot change a newer game or release its lock. Stage 4 also aborts the
active request's `AbortSignal`. Cancellation cannot preempt synchronous
JavaScript; providers must stop their own background work when signalled.

## Custom AI and configuration

Use `AIProvider<'engine-id', Options>` through `aiProviders`, then select the
provider with `ai.engine` or either `aiPlayers` configuration. Each provider
supplies metadata, `validateOptions(unknown): Options`, and a synchronous
`create(options): AIStrategy`. See the [provider guide](ai-providers.md) for
a complete example. Keep each engine ID as a literal generic argument to retain
engine-specific option inference. Broad `AIProvider[]` annotations erase that
relationship; prefer inferred provider tuples.

The target strategy receives `(input, { signal })`, with frozen board, O/X
symbols, status, variant metadata and stateless rules for simulation. It must
return a legal index and implement `dispose()`. Initialize expensive resources
lazily during calculation. Resources belong privately to each player/session;
disposal releases them once, including when a subscriber throws. Stop/restart/undo
preserve resources and RNG sequence. A new request may start immediately after
cancellation, so providers must distinguish pending background requests.

Direct `MoveStrategy` and session constructors are no longer consumer exports.
Migrate custom move selection to `AIProvider` / `AIStrategy`; pass the provider
in configuration rather than constructing a session. Internal board/context
adapters remain implementation details.

`TicTacToe.getCapabilities({ variant, aiProviders })` returns frozen compatible
engine and mode metadata without validating player options, creating engines or
loading resources. Only `classic-3x3` is public. Larger variants stay deferred.

Configuration now rejects unknown top-level and built-in AI fields, defined
fields belonging to another mode (`undefined` is treated as omitted), missing
or `undefined` AI-vs-AI player slots (use `{}` for the default engine),
unknown/duplicate engine IDs, incompatible variants,
unsupported difficulties and non-finite seeds. Remove `difficulty` from
`engine: 'random'` configurations; an explicit `undefined` is treated as omitted.
Alpha-beta defaults to `normal`. Its strength changed in 2.0.0-canary.3; see
[Changes since 2.0.0-canary.2](#changes-since-200-canary2). Both AI player
configurations are validated before factories run.
Invalid options and synchronous factory failures throw from construction.

The internal Game and provider input share variant rules. Human and AI answers
pass through the same legality gate. `illegal_move` is an additional human
refusal; AI rule
violations use `illegal_ai_move`. Providers can throw `AIProviderError` with
`ai_initialization_failed` or `ai_timeout`; sessions expose these codes as
serializable error actions. Other calculation failures remain `ai_failed`.

Worker/WASM execution and framework adapters remain later work.

## Changes since 2.0.0-canary.3

These changes come from integrating `2.0.0-canary.3` into a terminal UI.

| Change | Who is affected | Required steps |
| --- | --- | --- |
| `undoTo(movesCount)` with the current `movesCount` returns success without changes, cancellation or notifications. It used to be refused with `invalid_undo_target`, or `no_history` when no earlier position existed. | History views that list the current position and special-case it. Code or tests that expect the refusal. | Optional: remove the special case; pass the current position to `undoTo()` like any other entry. |
| AI-vs-AI `run()` accepts `{ moveDelayMs }`, a pause before each move. During a pause the phase is `ai-ready`; other actions are `busy`, and stop, restart, undo and dispose end the pause at once. Invalid options reject with `TypeError` or `RangeError`. New type `RunOptions`. | Apps that pace AI vs AI with their own timers around `step()`. | Optional: replace the timer loop with `run({ moveDelayMs })`; call it again after `stop()`, `restart()` or undo. |

## Changes since 2.0.0-canary.2

These changes prepare a pre-game setup screen: choices it can list,
validate and pass to the constructor without casts.

| Change | Who is affected | Required steps |
| --- | --- | --- |
| Alpha-beta has four levels: `easy`, `normal`, `hard`, `expert`. `easy` plays like the old `normal` (1 ply, 30% random moves). `normal`, still the default, now searches 2 plies with 15% random moves, so it blocks immediate threats. `hard` is unchanged. `expert` is a full search without random moves and cannot lose on `classic-3x3`. The alpha-beta provider `version` is `2.0.0`. | Apps that omit `difficulty` or pass `'normal'`: the AI is stronger. Tests that assert seeded `normal` move sequences or the provider version. | Pass `difficulty: 'easy'` to keep the previous default strength. Update seeded expectations and version checks. |
| Runtime `AI_DIFFICULTIES` (easiest first) and `isAIDifficulty()`; the `AIDifficulty` type. `AIConfig` uses this type. | Apps that hard-code the difficulty list or cast a selected value to pass it to the constructor. | List levels from `AI_DIFFICULTIES` or capabilities, and narrow untrusted values with `isAIDifficulty()`. |
| Runtime `SESSION_MODES`, `VARIANT_IDS` and `PLAYER_SYMBOLS`, with `isSessionMode()`, `isVariantId()` and `isPlayerSymbol()`. Capabilities return `SESSION_MODES` itself as `modes` when AI is supported. | Apps that keep their own copies of these unions as runtime values, or validate settings and CLI flags by hand. | Import the lists and guards; check a variant with `isVariantId()` before `getCapabilities()`. |
| Static `TicTacToe.getVariants({ mode?, aiProviders? })` lists the variants a mode supports, as the frozen descriptors `getCapabilities()` returns, typed as `SelectableVariant` with a `VariantId` ID. New types `VariantsOptions` and `SelectableVariant`. | Setup screens that call `getCapabilities()` for each `VARIANT_IDS` entry to filter variants by mode. | Optional: call `getVariants({ mode })` and pass a listed `id` on without a guard. |
| Providers may declare `acceptsSeed` and per-variant `customParameters` (`AIParameterSpec` ranges and defaults). Each `getCapabilities().aiEngines` entry, typed `AIEngineCapabilities`, reports `acceptsSeed` and the `customParameters` of the queried variant, or `null`. Built-in engines report `acceptsSeed: true`. New types `AIParameterSpec`, `AICustomParameters` and `AIEngineCapabilities`. | Setup screens that hard-code which engines take a seed. Code that compares engine entries with `toEqual` or uses `Omit<AIEngineMetadata, 'supportedVariants'>` for them. | Read option metadata from capabilities. Type entries as `AIEngineCapabilities`. Malformed metadata now throws `TypeError` when a game or query is built. |
| Alpha-beta accepts `difficulty: 'custom'` with `custom: { maxDepth?, mistakeRate? }` (type `AlphaBetaCustomOptions`); omitted values use `normal`. Its capabilities report the ranges in `customParameters`. `custom` is not added to `AI_DIFFICULTIES` or `difficulties`. `AIConfig['difficulty']` for alpha-beta is now `AIDifficulty \| 'custom'`. | Setup screens that want user-tuned AI. Code that switches exhaustively over the alpha-beta difficulty type. | Optional: offer `custom` when `customParameters` is not `null`. Handle `'custom'` in exhaustive switches. |
| `custom` is a reserved difficulty name: provider metadata that lists it in `difficulties` throws `TypeError`. For providers that declare `customParameters`, the `custom` option is reserved for that difficulty. | Custom providers with a difficulty named `custom`, or with `customParameters` and their own `custom` option. | Rename that difficulty or option. |
| `aiPlayers` is optional for `aivsai`; omitted means two alpha-beta players at `normal`, as `[{}, {}]`. `{ mode: 'aivsai' }` is accepted and typed as `AivsAiInstance`. | Code or tests that expect `{ mode: 'aivsai' }` without players to throw. TypeScript code that reads `aiPlayers` from a value typed `AivsAiOptions`, which is now possibly `undefined`. | Optional: drop `aiPlayers: [{}, {}]`. When reading `options.aiPlayers`, fall back to `[{}, {}]`. Configurations that pass players are unchanged. |

## Changes since 2.0.0-canary.1

These changes come from integrating `2.0.0-canary.1` into a terminal UI.

| Change | Who is affected | Required steps |
| --- | --- | --- |
| A win result now has `lines: readonly (readonly number[])[]`, every line completed by the final move. | Code that constructs a win `GameStatus` or `FinishedGameStatus` itself, such as test doubles, and deep-equality assertions on win results. Reading `status` and `winner` is unaffected. | Add `lines` when constructing a win; highlight cells with `gameStatus.lines.flat()` instead of re-implementing the rules. |
| `RejectionReason` adds `invalid_undo_target`, returned only by the new `undoTo()`. | Exhaustive maps typed with the full `RejectionReason`, such as `Record<RejectionReason, string>`. Maps keyed by one method's refusals are unaffected. | Add an entry for `invalid_undo_target`. |
| Snapshots add `moves` and `undoTargets`; instances add `undoTo(movesCount)`. | Apps that record notifications to rebuild history, or call `undo()` in a loop to reach a position. | Read `snapshot.moves` for the history and the latest move (`moves.at(-1)`), list `snapshot.undoTargets` as restorable positions, and call `undoTo(target)` once. |
| `HumanOptions` and `HumanInstance` types, with a matching constructor overload. | Apps that support PvP and singleplayer but not AI-vs-AI, and split construction per mode. | Type the options as `HumanOptions`; the constructor returns a `HumanInstance` with `start()` and `playMove()`. |
| Runtime `SESSION_PHASES` and `REJECTION_REASONS`, with `isSessionPhase()` and `isRejectionReason()`. | Apps that duplicate these unions as runtime values. | Import the frozen lists or guards instead of maintaining a copy. |
| The npm package includes `docs/`. | Readers of the bundled README in `node_modules`. | None. |
| `move` event payload fields are `readonly`, matching `GameMove`. | Code that assigns to a received `move` payload. | Copy the payload before changing it. |

```js
// Before (2.0.0-canary.1): undo repeatedly to reach a recorded position.
while (game.movesCount > target && game.undo().status === 'success') {}

// After: one cancellation and one notification; refused if not in undoTargets.
game.undoTo(target);
```

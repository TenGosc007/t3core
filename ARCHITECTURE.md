# Architecture

`t3core` is a framework-independent TypeScript library for Tic Tac Toe. It
provides game rules and history, AI move selection, session orchestration,
and a typed facade. React integration is described in the [React guide](docs/framework-integration.md);
the runtime library has no React dependency.

## Public API and internal modules

The public API is the set of values and types re-exported by
[`src/index.ts`](src/index.ts), and by [`src/rust.ts`](src/rust.ts) for the separate entry
`t3core/rust`. Consumers import from `t3core`. Its runtime exports are `TicTacToe`,
`AIProviderError`, the pure [`summarizeGame`](src/sessions/summary.ts) and
[`replayBoard` and `replayPosition`](src/game/replayBoard.ts), and frozen enumerations, each with its type guard:
[session](src/sessions/constants.ts) `SESSION_MODES`, `SESSION_PHASES`, `REJECTION_REASONS` and `ENGINE_ERROR_CODES`;
[game](src/game/constants.ts) `PLAYER_SYMBOLS`, `VARIANT_IDS`, `FORFEIT_REASONS`, `WIN_REASONS` and `DRAW_REASONS`; the
[engine list](src/ai/providers/players.ts) `AI_ENGINE_IDS`; and the
[difficulty list](src/ai/difficulty.ts) `AI_DIFFICULTIES`. Other exports are types.
Contract tests check that each enumeration lists exactly the members of its union type.
Every closed set of names follows one pattern instead of a TypeScript `enum`:
a union type for consumers, a frozen list with a guard, and, where runtime
code dispatches on `string`-typed values, a constant object such as
[`VARIANT`](src/game/constants.ts) or [`BUILTIN_ENGINE`](src/ai/providers/players.ts).
ESLint reports variant and engine ID literals in runtime code; the
[`t3core-enumerations`](.agents/skills/t3core-enumerations/SKILL.md) skill
describes the pattern and how to add a member.
[`package.json`](package.json) exposes the package root, `t3core/rust` and `t3core/package.json`;
source paths and internal barrels are not supported package subpaths.
An `export` inside an implementation file does not by itself make a symbol
public to npm consumers.

The [README](README.md) and the [guides](docs/README.md) describe public usage
and action outcomes; the [provider guide](docs/ai-providers.md) covers custom AI
engines, and the migration guides ([5.0](docs/v5-migration.md), [4.0](docs/v4-migration.md), [3.0](docs/v3-migration.md), [2.0](docs/v2-migration.md)) cover breaking changes.

| Module | Responsibility | Boundary |
| --- | --- | --- |
| [`game`](src/game/Game.ts) | Owns board state, player turns, status, history, and synchronous state notifications. | `Game` and `Board` are internal; immutable domain data types and `replayBoard` and `replayPosition`, which rebuild a position from its moves, are public. |
| [`strategies`](src/strategies/strategies.types.ts) | Defines variant metadata, move legality, legal indices and status evaluation for live and simulated positions. | Read-only `GameRules` is public; `GameStrategy` and variant resolution are internal. Implements classic 3×3 and the n-in-a-row 5×5, 7×7 and 15×15 (Gomoku) boards, Ultimate Tic Tac Toe on 9×9 and vanishing symbols on 3×3, 5×5 and 7×7. |
| [`ai`](src/ai/providers/types.ts) | Chooses moves; defines provider validation, factories, cancellation and cleanup contracts. Includes alpha-beta, Monte Carlo tree search, random selection, and seeded RNG. | Public `AIProvider` creates private `AIStrategy` instances. `MoveStrategy`, engine classes, search helpers and adapters are internal. |
| [`sessions`](src/sessions/BaseSession.ts) | Coordinates `Game`, human input, AI, lifecycle, events, and stale operations; enforces the undo and pause settings, measures time and summarizes finished snapshots. | All session classes are internal; facade instance, event, result and snapshot contracts are public. |
| [`facade`](src/facade/TicTacToe.ts) | Validates mode/configuration, resolves game settings and per-instance provider catalogs, describes AI players, constructs sessions and exposes capability metadata. | `TicTacToe` exposes mode-specific facades and static `getCapabilities` and `getVariants`. Wrappers, catalog and construction helpers are internal. |
| [`utils`](src/utils/getWinnerFromFields.ts), [`constants`](src/constants/gameConstants.ts) | Shared winner detection, [line windows and the winnable-line check](src/utils/lineWindows.ts), and default symbols. | Implementations and constants remain internal. |

### Contract ownership

| File | Responsibility |
| --- | --- |
| [game/contracts.ts](src/game/contracts.ts) | Fixed O/X symbols, immutable position types, implemented variant metadata, and running/terminal results. |
| [sessions/state/types.ts](src/sessions/state/types.ts) | Mode-aware session snapshots and valid phase/result/input combinations; game settings, the AI players of a game and timing. |
| [ai/providers/players.ts](src/ai/providers/players.ts) | Built-in engine IDs, the description of one AI player, and `externalPlayer()`, which describes an engine from `aiProviders` by its registration ID and declared settings. |
| [sessions/summary.ts](src/sessions/summary.ts) | The serializable game summary computed from a finished snapshot. |
| [sessions/results.ts](src/sessions/results.ts) | Action results, method-specific refusals, and serializable AI errors. |
| [facade/options.ts](src/facade/options.ts) | Mode-specific configuration with options tied to registered AI engine IDs. |
| [facade/types.ts](src/facade/types.ts) | Runtime per-mode instances, generic constructor and static discovery. |
| [ai/providers/types.ts](src/ai/providers/types.ts) | Provider metadata, normalized option validation, private factories and cancellable strategies. |
| [facade/catalog/types.ts](src/facade/catalog/types.ts) | Read-only capability discovery inputs and outputs. |
| [strategies/strategies.types.ts](src/strategies/strategies.types.ts) | Public simulation rules and internal variant strategy contract. |

## Dependency direction

The main implementation dependencies are shown below. Shared contracts and
defaults are omitted; AI reads game types without owning or mutating a `Game`.

```mermaid
flowchart TD
    Facade[facade] --> Sessions[sessions]
    Facade --> AI[ai]
    Facade --> Game[game]
    Sessions --> Game
    Sessions --> AI
    Game --> Rules[strategies: variant rules]
    AI --> Rules
    AI --> Utils[utils]
    Rules --> Utils
```

The facade constructs either a human-driven wrapper or an AI-vs-AI wrapper
([instances.ts](src/facade/instances.ts)), so unsupported mode methods are absent
at runtime as well as in types. Common observation/lifecycle delegation is shared.
The overloaded constructor type is attached at a single documented TypeScript
boundary; source and installed-consumer tests check its mode-specific guarantees.
A final overload accepts the `TicTacToeOptions` union and returns the instance
union, after the literal-mode overloads that keep precise instance types.
The constructor returns a concrete facade object; consumers identify its mode
through `mode`, not class identity.

Keep orchestration in sessions and construction in the facade. The game
layer must remain usable without AI or sessions. AI strategies receive
read-only data rather than a mutable game or a UI callback. Variant rules
must stay independent of session lifecycle. Shared contracts live with
their owning module; avoid importing the public root barrel back into
implementation modules and introducing dependency cycles.

The canonical [domain contracts](src/game/contracts.ts) define fixed O/X symbols,
board cells and immutable running/terminal results. Internal leaf type files
re-export these definitions; public providers and snapshots use the same types.

`GameStrategy` describes a variant and evaluates legality and status without
owning mutable state. Game delegates both human and AI validation to these rules.
Providers receive the same stateless rules for simulation and choose a move.
Classic 3×3 keeps its own rules and frozen winning combinations, which the
full alpha-beta search shares. [`createNInRowStrategy`](src/strategies/variants/nInRow.ts)
builds the rules of the larger boards from a descriptor: it lists every
window of `winLength` cells with `createLineWindows`, and its `drawRule`
decides when a position without a winner is drawn. `full-board` waits for the
last cell; `no-winnable-line` draws as soon as `hasWinnableWindow` finds no
window free of the opponent whose empty cells fit its owner's remaining moves.
That check is sound, so it never ends a game that could still be won, and
because it lives in `getStatus`, Game, snapshots, undo and AI simulations all
see the same draw.

[`ultimateStrategy`](src/strategies/variants/ultimate.ts) keeps the flat board of
81 cells; [`ultimateBoard.ts`](src/strategies/variants/ultimateBoard.ts) maps
them to small boards. Its legal moves depend on the last move, which `Game`
passes from the history and the rules demand for a position with symbols:
guessing would return illegal moves. `getStatus` needs only the board, and a
draw is reported as soon as no line of small boards is winnable, so a running
game always has a legal move. The optional `getUltimateState` fills
`snapshot.ultimate`, and `isCellInPlay` lets `replayBoard` check the small board
without evaluating the status twice.

[`createVanishingStrategy`](src/strategies/variants/vanishing.ts) builds the rules
of the boards where a player keeps `markLimit` symbols. The board alone doesn't
say which symbol is the oldest, so everything that needs the order reads the
list of moves: `getVanishing` returns the symbols that vanish next, and `Board`
clears the cell in the same history entry as the new symbol. Legality needs
only the board. `getStatus` finds a repeated position from the
optional `moves`: once both players are at the limit, the last `2 * markLimit`
moves are the position, so no other history is kept. Undo, `replayBoard` and
snapshots therefore see the same draw. `replayBoard` checks the status before every
move here, because a later move can break up a completed line. `replayPosition`
shares that replay and derives the remaining fields from the same strategy
functions as `Game`; a test compares them with the snapshot after every move.

Adding a board variant requires updating `VariantId`, `VARIANT_IDS`, the
`VARIANT` object, the game variant registry and its tests. Alpha-beta
dispatches on the variant ID: the full search handles only classic 3×3, and
[the heuristic search](src/ai/engines/alphabeta/heuristicSearch.ts) needs
presets in `HEURISTIC_CONFIG` and a custom depth limit in `HEURISTIC_MAX_DEPTH`
for every n-in-a-row variant it supports. Ultimate has a search of its own with
presets in `ULTIMATE_CONFIG`, and so do the vanishing variants with
`VANISHING_CONFIG`; their custom depth limits are in
`ALPHA_BETA_VARIANT_PARAMETERS`. MCTS needs an entry in `BOARDS` and
`MCTS_CONFIG` of its [configuration](src/ai/engines/mcts/config.ts), and the
Rust provider a depth limit where it searches deeper.

## State, snapshots, and history

[`Board`](src/game/Board.ts) owns mutable storage. Empty fields contain
numeric labels; occupied fields contain string player symbols. Operations
use zero-based indices. The default symbols are `O` and `X`, with `O` starting.

The exposed `BoardSnapshot` is a cached, shallow-frozen copy. Repeated reads
return the same array until a board mutation, history restore, or reset.
Writing a field records a new history array. `backToMove(index)` restores
an existing history entry; making a subsequent move truncates its future.
`movesCount` counts recorded moves, so restoring history alone does not
truncate that count. Board also records the cell written by each move;
`Game.moves` exposes the moves up to the restored history entry as a cached,
frozen list of `{ player, position }`, and the next move truncates it with the
board history.

`Game.snapshot` caches `{ board, currentPlayer, gameStatus }`. Its reference
remains stable between accepted state operations and changes after a
successful `savePlayerMove`, successful `backToMove`, `forfeit` or
`agreeDraw` of a running game, or `reset`. Rejected
moves do not replace it. Its board array is always frozen at runtime. The
low-level snapshot wrapper is not frozen, and status freezing is not a general
low-level guarantee; treat the surrounding objects as read-only too.

Sessions own a separate [SessionStore](src/sessions/state/SessionStore.ts).
`snapshot` and stable bound `getSnapshot()` return the same full session state:
board, resolved variant, small boards of Ultimate, symbols that vanish next,
mode, human symbol, current player, result, phase, input availability, legal
moves, current move count, move history, undo availability and targets, error,
game settings, AI player descriptions and timing. Settings and AI player
descriptions are frozen once per session and shared by every snapshot. With
`undo: false`, undo targets are always empty. The entire snapshot, including
nested arrays and metadata, is frozen. Repeated reads reuse its reference. A
phase-only change reuses the board, the legal-moves, moves and undo-target
arrays, `ultimate` and `vanishing`; a forfeit or agreed draw keeps the board but replaces the
last two, because nothing is next any more; disposal replaces the undo targets with an
empty array. Session `movesCount` is the length of `moves` for the current
position; it does not count retained future history. A win result carries every
line completed by the final move; the rules return frozen references to their
winning combinations or windows. On the larger boards a run longer than
`winLength` is reported as each window it contains.

Snapshot types encode valid phase/result/input combinations. Narrowing on
`phase` determines input availability and the result: `finished` has a terminal
result and disables play, while `error` carries an AI error and a running
position. PvP and remote games cannot enter AI phases; AI-vs-AI cannot enter `human-turn`,
and only a remote game enters `remote-turn`.
Disposed snapshots preserve the previous result/error but disable play and undo.

Types cannot prove board length, numeric bounds, occupancy, turn ownership or
consistency between the board and its result. Runtime rules validate moves;
the session boundary validates O/X data and freezes the complete snapshot.
Reference stability, notification ordering and independent subscription cleanup
are runtime guarantees verified by tests, rather than by types alone.

The store attaches no listeners to Game. Sessions commit state after their
domain mutations and Game callbacks return. Direct constructors accept a
pre-populated Game, but subsequent mutations must go through the session.
External writes to an injected Game bypass coherent session observation.

Board accessors throw `RangeError` for invalid indices. `Game.savePlayerMove`
and `Game.backToMove` instead return their documented status values for
invalid input. `Game.isFieldSelectedByIndex` delegates to the board and can
throw. Keep these contracts distinct when changing validation.

## Notifications and event ordering

There are three notification surfaces:

| Surface | Payload | When it notifies |
| --- | --- | --- |
| `Game.on(GameEvent.STATE_CHANGE, handler)` | `GameEventPayload`: `{ board, currentPlayer, gameStatus }` | Synchronously after an accepted move, forfeit, agreed draw, history restore, or reset has updated the snapshot. |
| Session/facade `subscribe(callback)` | No arguments; read `getSnapshot()` in the callback. | After session moves, phase changes, errors and reset, in every mode. |
| Session/facade `on(event, handler)` | Typed gameplay payload from `GameSessionEventPayload`. | During session operations, as described below. |

`subscribe` and `getSnapshot` are stable, bound functions. Registration does not
notify immediately. A phase change can notify without changing the board.
Each subscription has its own idempotent cleanup, even when the same callback is registered
twice. For `on`/`off`, remove a listener with the same handler reference.

Session events carry these payloads, without a `type` field:

| Event | Payload | Meaning |
| --- | --- | --- |
| `move` | `{ player, position, removed }` | A move has been applied; `removed` is the cell whose symbol vanished with it, or `null`. |
| `turn` | `{ player }` | Control passes to the next player; human-driven `start()` also announces the opening human turn. |
| `ai-thinking` | `{ player }` | An AI calculation is about to start. |
| `finished` | `{ result }` | The session reached a win or draw, with a terminal move, a forfeit or an agreed draw. |

When callbacks do not invalidate the operation or throw, an accepted move updates
Game and emits `STATE_CHANGE`. The session then commits its full snapshot and
notifies session/facade subscribers before emitting `move`. A terminal move
is followed by `finished`.
A nonterminal PvP, remote or AI move is followed by `turn`. A nonterminal human move
in single-player instead starts `ai-thinking` and the AI calculation; the
AI's reply then emits its own `move` and `turn` or `finished`. Subscribers
observe both board snapshots separately. If the human ends the game, there
is no AI reply.

An opening AI turn publishes `ai-thinking` before its event and calculation.
A human move commits the board together with `ai-thinking`; the reply commits
`human-turn` or `finished`. AI-vs-AI `step` commits `ai-ready` after a nonterminal
move, while `run` stays in `ai-thinking` between moves. A paced
`run({ moveDelayMs })` instead commits `ai-ready` after each move and waits in it
before the next calculation, keeping its operation lock so other actions stay
`busy`. The pause races the operation's cancellation and clears its timer when
cancelled, so stop, restart, undo and dispose end it at once. The terminal snapshot
is published once. Reads and rejected/busy actions do not notify.

```mermaid
flowchart LR
    Idle[idle] --> Start[start]
    Start --> Human[human-turn]
    Start --> Thinking[ai-thinking: AI opens]
    Human --> Move[human move]
    Move --> Thinking
    Thinking --> Human
    Thinking --> Finished[finished]
    Move --> Finished
    Thinking --> Error[error]
```

The diagram shows the main single-player turn. Stop enters `paused`; start
resumes it. Restart resets and starts a human-driven game, or returns AI-vs-AI
to `ai-ready`. Undo and undoTo restore a decision without triggering AI. Dispose is final.

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> active: start / step / run
    active --> paused: stop
    paused --> active: start / step / run
    active --> finished: terminal move / forfeit / agreeDraw
    paused --> finished: forfeit / agreeDraw
    error --> finished: forfeit
    active --> error: AI failure
    finished --> active: undo
    error --> active: undo with history
    active --> active: undo / restart
    paused --> paused: undo
    paused --> active: restart
    error --> active: restart
    finished --> active: restart
    idle --> disposed: dispose
    active --> disposed: dispose
    paused --> disposed: dispose
    finished --> disposed: dispose
    error --> disposed: dispose
```

Here `active` groups human turns, AI calculation and AI-vs-AI readiness.
For AI-vs-AI, restart/undo stop at readiness rather than continuing autoplay.
An exception from internal `Game` listeners can also publish `paused` when it
interrupts a move; application callbacks cannot interrupt one.

Callbacks run synchronously at each emission. [`reportUncaught`](src/sessions/reportUncaught.ts)
isolates each subscriber and event handler: its exception is rethrown in a
microtask, and delivery and the operation continue. A callback can also call
`restart()` or start another operation from a ready-state callback, so session code
checks generation and operation identity after callbacks and awaited work.
A nested publication supersedes the remaining old notification delivery.
Restart publishes the reset position and resumes according to mode. Low-level
Game reset emits only its own domain notification; session observation remains
owned by the session.

## Lifecycle, concurrency, and cancellation

Construction performs no moves and emits no opening events. Register
listeners before starting a session.

| Mode | Entry points | After restart / undo |
| --- | --- | --- |
| `pvp` | `start()`, then `playMove(index)` | Human turn; undo restores one move. |
| `singleplayer` | `start()`, then `playMove(index)`; start/resume calculates an AI turn when needed. | Restart starts automatically; undo restores the last human decision and any AI reply. |
| `aivsai` | `step()` for one move or `run()` to completion. | `ai-ready` without autoplay; undo restores one move. |
| `remote` | `start()`, then `playMove(index)` for the local and `receiveMove(index, moveNumber)` for the other player. | Neither; `undo` and `stop` are refused with `disabled` and the facade has no `restart`. |

[`BaseSession`](src/sessions/BaseSession.ts) owns generation/operation guards,
shared lifecycle actions, snapshot publication and event dispatch. Snapshot
phase is the lifecycle authority; there is no parallel lifecycle enum.
The shared start flow delegates turn resumption to `_resume` (Template Method);
single-player overrides it to calculate AI when appropriate.
[`SessionOperation`](src/sessions/operations/SessionOperation.ts) owns the lock
identity, a cancellation promise and a separate AbortController for each AI
calculation. Variant rules live in strategies; Game owns position and history.

`start` is idempotent on active or finished human-driven sessions. An overlapping
action returns `rejected/busy`. `stop` preserves the position in pause; the
mode's start/step/run resumes it. Stop before start, after completion, in error
or while already paused is a successful no-op. Error state blocks further
start/playMove/step/run until restart or a valid undo. A session created with
`pause: false` refuses `stop`, and one created with `undo: false` refuses
`undo` and `undoTo`, with `rejected/disabled` after the disposal check and
before any cancellation.

With `timing: true`, which requires both refusals, an internal
[`SessionClock`](src/sessions/state/SessionClock.ts) reads a monotonic time
source at turn boundaries: the game starts at the first start (or
step/run in AI-vs-AI), a human move counts from the previous move, and an AI
move counts its calculation, measured in `_selectMove`. `_selectMove` also
records when each AI request starts and forgets it by its signal when the
request settles, so a stale request never clears a newer one. The read-only
`turnElapsed()` query, behind `getTurnElapsedMs()`, reads the time source on
demand from these marks; nothing ticks between them. Moves are recorded after
the generation check, before publication, so stale answers add nothing and a
move's snapshot already carries its time. The clock replaces its frozen timing
only when a move or an early end is recorded or restart resets it, so phase-only snapshots keep
the reference and timing adds no publications. Tests inject the time source
through the session constructors.

`restart`, `stop`, `forfeit`, `agreeDraw`, valid `undo` and `dispose` invalidate old work before callbacks.
Every asynchronous continuation checks generation and operation identity before
validation or mutation and after helpers/callbacks. Old actions promptly report
`aborted` even if a strategy never resolves. Late rejections are consumed without
changing the current position/error. Only a lock's owner can release it.
A ready-state publication releases its lock before notifying, but the operation
keeps delivering its `move`/`turn` events until its own `finally`. A
`start`/`playMove`/`step`/`run` requested during that delivery is accepted and
deferred until the events are delivered; it then validates the current state.
If restart, stop, a valid undo or disposal invalidates the operation before the
deferred action resumes, the deferred action checks its generation and reports
`aborted`. Invalidation happens immediately. Human moves are validated before
claiming an operation, so a rejected move never supersedes one.

[`getUndoTargets`](src/sessions/state/getUndoTarget.ts) lists the restorable
positions using the current number of plies and fixed alternating O/X turns.
PvP/AI-vs-AI can restore every earlier ply. Single-player can restore only
positions where the human is to move, so `undo()` (the latest target) restores
the position before the last human move: one ply if AI has not replied
(including a terminal human move), otherwise two. An AI opening alone has no
undo target. The same list supplies the snapshot's `undoTargets` and `canUndo`,
so they cannot disagree with the actions. Targets are Game history indices;
restoring and branching use the existing domain history.

`undo()` and `undoTo(movesCount)` share one restore path: a single operation,
`backToMove` and publication. They clear errors, preserve pause, emit no
new-move/turn events and never start AI. Targets are validated before
invalidating operations, so a no-history or invalid-target refusal does not
cancel work. `undoTo` of the current `movesCount` succeeds before any of this:
it neither cancels work nor publishes, so history views can list the current
position without special cases.

`forfeit(player, reason)` of the human-driven modes validates its arguments, then
its phase, and only then invalidates operations. `Game.forfeit` replaces the
status and keeps the board and moves; the variant rules know nothing about it,
so a history restore or reset, which derive the status from the position,
remove the result, and replayed moves do not reproduce it. The clock adds the
unfinished turn to the player to move. One publication is followed by
`finished`, without `move`. In singleplayer only the human can forfeit.
`agreeDraw()` of PvP and remote games shares this path in `BaseSession._endEarly`; the offer and
its acceptance belong to the application.

[`TwoPlayerSession`](src/sessions/TwoPlayerSession.ts) holds what
[`PvPGame`](src/sessions/PvPGame.ts) and [`RemoteGame`](src/sessions/RemoteGame.ts)
share: applying one human move with its publication and events. `RemoteGame`
adds turn ownership. `_readyPhase` compares the current player with the local
symbol, and `receiveMove` compares the move number with the history before it
looks at the turn or the result, so a repeated message is always reported as a
duplicate. A received move during event delivery waits like a local one, and
waiting moves are applied in the order they arrived. Transport, player identity,
game IDs and disputes between the two sides belong to the application.

The `initialMoves` option fills `Game` before its session exists. `buildSession`
checks the list with the replay of `replayBoard` and applies it through
`savePlayerMove`, before it creates any AI strategy, so an invalid list leaves
nothing to release. The session then starts in `idle`, or `finished` when the
moves end the game, and undo keeps `idle`. `SessionClock` cannot know the time of
those moves, so the option excludes `timing`.

`dispose` marks the instance closed before notifications, publishes a final
frozen snapshot preserving board/result/error, and removes all listeners in
cleanup. Owned strategies are disposed once; every player is cleaned up even if
another cleanup fails. Dispose never throws: subscriber and cleanup exceptions
are reported as uncaught, in that order. Later subscriptions are inert. Gameplay
event delivery stops when a listener invalidates the operation or disposes;
remaining listeners do not receive an obsolete event. Repeated disposal is safe.
Sessions and the facade have no `reset()`: restart starts a new game, and only
internal Game/Board storage keeps synchronous reset operations.

[`results`](src/sessions/results.ts) owns the adopted shared action envelope:
`success` with `value`, `rejected` with `reason`, `aborted`, or `error`.
All actions are asynchronous except synchronous stop/undo and void dispose.
Run's success value is a frozen terminal result; repeating run after completion
returns it without new moves or notifications. AI failures return serializable
error data and publish error state. Invalid configuration throws from the
constructor. Application callback errors never change a result and are not AI errors.

Cancellation combines the logical promise race with a cooperative `AbortSignal`.
Only an active request is aborted; completed requests are detached first. The
generation and lock are invalidated before abort dispatch, and checked again
after it, because an abort listener may synchronously start newer work.
A human move is still refused with `busy` while the snapshot reports
`ai-thinking`, so a listener cannot play the AI's turn before stop publishes
`paused`. Providers stop their own calculations; sessions discard stale answers even when
the signal is ignored. Stop/restart/undo preserve engine resources; disposal
releases them. Neither signals nor promises preempt synchronous JavaScript:
alpha-beta and random calculate in one synchronous step, while MCTS splits its
work into slices of about 12 ms, yields to the event loop between them and
checks its signal after each yield. The yield is `setImmediate` in Node.js
and a message port in browsers, because browsers clamp nested `setTimeout(0)`
calls to 4 ms and throttle timers in background tabs; a timer is the
fallback. The Rust engine also calculates in one synchronous step after its
module has loaded. Worker execution is deferred.

## AI strategy contract

The facade accepts typed per-instance `AIProvider` objects through `aiProviders`.
The selected `engine` determines its option type. A catalog validates metadata,
duplicates, complete variant compatibility and difficulty before calling
`validateOptions(unknown)` for normalized options. Both AI players are validated
before factories run. `create(options)` synchronously returns a fresh private
`AIStrategy`; expensive initialization belongs in its first calculation.
Construction failures clean up any previously created players. The catalog
also describes each prepared player for snapshots and summaries: a built-in
provider carries a `describe` function that reads the resolved difficulty,
custom parameters and seed from its own normalized options, so adding an
engine does not touch the catalog; a provider from `aiProviders` has none and
is described as `external` with its registration ID in `provider`. Its
`configuration` holds the difficulty, custom parameters and seed that the
catalog resolved from the provider's metadata, never its other options. The
top-level `difficulty`, `custom` and `seed` stay `null`, because applications
narrow the union by them. Sessions created without the facade, which only tests do, describe
external seats without a provider ID. Whether an entry is built in
comes from where the catalog registered it, not from its ID.

```mermaid
flowchart TD
    Options[Mode + variant + aiProviders] --> Catalog[Per-instance catalog]
    Catalog --> Capabilities[Frozen metadata: no factories]
    Catalog --> Validate[Validate all player options]
    Validate --> Factory[Create private AI strategies]
    Factory --> Adapter[Internal ProviderMoveStrategy adapter]
    Adapter --> Session[Session owns lifecycle and cleanup]
    Session --> Input[Frozen AIInput + per-request AbortSignal]
    Input --> Calculate[AIStrategy.calculateMove]
    Calculate --> Guard[Check generation and Game move legality]
    Guard --> Apply[Apply move and publish snapshot]
```

`AIStrategy.calculateMove(input, { signal })` receives frozen board/status/variant
data, fixed O/X symbols and read-only simulation rules, and returns a move index.
It has a required synchronous `dispose()` method. See the
[provider guide](docs/ai-providers.md) for ownership and Worker bridge constraints.
`TicTacToe.getCapabilities` exposes only frozen metadata; it never validates
player options or invokes factories. Its default is alpha-beta when compatible,
otherwise null. No implicit fallback to custom providers is selected.
`TicTacToe.getVariants` builds the same catalog for each variant in the rule
catalog and keeps those whose capabilities include the requested mode. It
narrows each descriptor ID to `VariantId` with `isVariantId`; contract tests
keep `VARIANT_IDS` equal to the rule catalog.

The internal adapter separates the provider extension contract from existing
board/context engine implementations. This is an internal boundary, not a second
consumer API:
[`MoveStrategy.calculateMove`](src/ai/types.ts) receives a `BoardSnapshot`
and `MoveContext` (`aiSymbol`, `opponentSymbol`, `gameStatus`, and for sessions the
variant, its rules, the last move and the list of moves), plus an optional
third `{ signal }` request, and returns
`Promise<number>` with a legal empty field's zero-based index. Strategies
must preserve their input board. Built-in alpha-beta searches a private copy
and restores simulated moves while searching.

Built-in strategies reject with `MoveStrategyError("no_legal_moves", ...)`
when no empty field exists. Sessions validate returned indices and report an
`illegal_ai_move` error action for an invalid result. Other current strategy
errors report `ai_failed`. `AIProviderError` supplies `ai_initialization_failed`
and `ai_timeout`; these become serializable error actions. [sessions/engineError.ts](src/sessions/engineError.ts)
performs this mapping: it recognizes provider errors by name and validated
code rather than `instanceof`, because a provider may load the other build of
the package, and it always produces a nonempty message. The provider adapter
turns synchronous throws and plain returned values into promises. A failure is never
converted into a successful finish. Internal strategies may supply optional
`dispose()`, transferring ownership to their session. Consumer extensions always
use providers and required `AIStrategy.dispose()`.

Seeded strategy instances keep an RNG sequence across calculations. A
session restart does not recreate its strategies or rewind their RNGs;
recreate them (or the facade) to replay the original sequence.

Built-in provider behavior versions are independent of the package version.
Alpha-beta is at `2.2.0`: `2.0.0` added `easy` and `expert` and changed
`normal`, `2.1.0` added the larger boards without changing 3×3 play, and `2.2.0`
added `ultimate-9x9` and the vanishing variants, as did `1.1.0` of random and MCTS. Every built-in engine supports every ID in
`VARIANT_IDS`; `BUILTIN_PROVIDERS` lists alpha-beta, MCTS and random in the
order capabilities report them, and `BUILTIN_ENGINE` names their IDs for
internal code.
On the n-in-a-row boards alpha-beta searches to a depth limit with an incremental
line heuristic, considers only cells within a field of view of occupied ones,
and on stronger levels scores one-short lines and unblockable double threats
as wins. Its presets per variant live in `HEURISTIC_CONFIG`, and the custom depth
limits, chosen to keep the slowest move near a quarter of a second, in
`HEURISTIC_MAX_DEPTH`. `AI_DIFFICULTIES` in `ai/difficulty.ts`
orders the levels from easiest to strongest. It supplies the provider metadata,
option validation and the public `AIDifficulty` type; `ALPHA_BETA_CONFIG`,
`HEURISTIC_CONFIG`, `ULTIMATE_CONFIG`, `VANISHING_CONFIG` and `MCTS_CONFIG` must define every level.

On `ultimate-9x9` both searches share
[`UltimatePosition`](src/ai/engines/ultimatePosition.ts), which keeps each small
board as two bit masks and undoes moves in reverse order. Its score counts the
lines of small boards each player can still win. The threat rules of the line
search do not apply: a line one small board short may never be completed, because
the opponent decides where its owner plays. The
[alpha-beta search](src/ai/engines/alphabeta/ultimateSearch.ts) therefore counts
only a legal winning move as a win.

On the vanishing variants both searches share
[`VanishingPosition`](src/ai/engines/vanishingPosition.ts), which wraps the
`LinePosition` of the n-in-a-row boards with each side's moves in order. Placing
a symbol lifts the oldest one, and undo puts it back. A one-short line is a
threat only without its owner's oldest symbol, and it can't be blocked when the
missing cell holds the defender's own oldest symbol; `defense` reports both cases.
The early-draw check of `LinePosition` must not be used there, because blocked
lines reopen. On 3x3 the
[alpha-beta search](src/ai/engines/alphabeta/vanishingSearch.ts) of `expert` is
deep enough for the longest forced win, which a test checks against an independent solver.

The [MCTS tree](src/ai/engines/mcts/mctsSearch.ts) plays a
[`SearchGame`](src/ai/engines/mcts/searchGame.ts), which chooses the candidate and
playout moves of a kind of board. [`lineGame.ts`](src/ai/engines/mcts/lineGame.ts) shares the incremental
[`LinePosition`](src/ai/engines/linePosition.ts) with the heuristic alpha-beta
search: window counts, threats, candidate moves and the early-draw check. Its
tree expands the candidates near the symbols in priority order, selects by UCT
and returns the most visited root move. Easy and normal run plain MCTS with
random playouts; hard, expert and custom run hybrid MCTS. Its tree keeps only a
winning move, or else the block of the opponent's win, when one exists, and its
playouts take a win, block a loss and otherwise pick the most promising of a
few nearby cells. [`ultimateGame.ts`](src/ai/engines/mcts/ultimateGame.ts) does the
same with every legal move of an `UltimatePosition`, and plays to the end of the game.
[`vanishingGame.ts`](src/ai/engines/mcts/vanishingGame.ts) plays a `VanishingPosition` with short playouts.
The budget is a number of simulations, never time, so a seed reproduces the
moves on any machine. Each calculation builds a fresh tree; a tree is never
reused across moves, because strategies survive restart and undo.
Provider catalogs are local; they never mutate a global registration list.
A catalog copies each provider's option metadata (`acceptsSeed`, `algorithm`,
`implementation`, and the `customParameters` entry for its own variant) when it
is built, so capabilities report `acceptsSeed: false` and `null` for the others
when a provider omits them.
The entries of the shipped engines are built once per variant and shared,
because their metadata is frozen; providers from `aiProviders` are validated
and copied for every catalog.
`ProviderCatalog.prepare` accepts the reserved `custom` difficulty only for an
engine with parameters for its variant and normalizes the `custom` object
against them before `validateOptions`. Alpha-beta turns the normalized values
into search settings with random tie-breaks; its presets stay in `ALPHA_BETA_CONFIG`.
MCTS reads `iterations` and `exploration` and always uses hybrid playouts.

### Rust engines

[`src/rust.ts`](src/rust.ts) is the entry `t3core/rust`. Its engines are
ordinary `AIProvider` objects that applications register through `aiProviders`,
so the catalog and sessions do not know about WebAssembly, and the main entry
does not contain it. The work is split at one call per move:

| Part | Responsibility |
| --- | --- |
| [`rust/engine`](rust/engine/src/lib.rs) | The search. `lib.rs` converts JavaScript values; the search modules are plain Rust, tested with `cargo test`. `classic.rs` searches 3x3 completely; `lines.rs` searches the larger boards to a limited depth on a `LinePosition`, like `heuristicSearch.ts`; `ultimate.rs` searches an `UltimatePosition`, like `ultimateSearch.ts`; `vanishing.rs` searches a `VanishingPosition`, which it builds from the list of moves, like `vanishingSearch.ts`. A call returns every best move and leaves only the line layout of its board size for the next one. |
| [`RustAlphaBetaStrategy`](src/ai/engines/rust/RustAlphaBetaStrategy.ts) | Levels, mistakes, tie-breaks and the seeded generator, used in the same order as in `AlphaBetaStrategy`. |
| [`loadEngine`](src/ai/engines/rust/loadEngine.ts) | One lazily created module instance for all games; a failure becomes `ai_initialization_failed` and the next calculation tries again. |
| [`provider`](src/ai/engines/rust/provider.ts) | Provider metadata, engine IDs and the guard. |

Option validation is shared with the built-in engines in
[`engineOptions.ts`](src/ai/providers/engineOptions.ts). `alphabeta-rust`
supports every variant and reads its levels from the configuration of the
TypeScript engine.
[A test](src/tests/ai/rustAlphaBeta.test.ts) compares the moves of both engines
on every reachable 3x3 position and on positions from random games on the larger
boards. A change to one search needs the same change to the other, unless it
only saves work. Both searches skip moves that cannot matter when a line is one
symbol short, and on the n-in-a-row boards a deep Rust search also remembers the
positions it has scored.
[Another test](src/tests/ai/heuristicSearch.test.ts) compares the TypeScript
search with one that takes no shortcuts. Only the range of the custom `maxDepth`
differs: the Rust provider allows deeper searches on the larger boards.

## Build and verification boundaries

[`scripts/build-rust.mjs`](scripts/build-rust.mjs) compiles `rust/engine` and
writes the bindings and the module, inlined as base64, to
`src/ai/engines/rust/generated`, which Git ignores. TypeScript, the tests and
the build import those files, so `yarn build:rust` runs first.

[`tsup.config.ts`](tsup.config.ts) bundles each public entry into CommonJS
and ESM with matching declarations, as minified ES2020 without preserved
function names, so bundlers can drop unused exports; `package.json` declares
the package free of side effects. Package `exports` selects the right
format. [`scripts/postbuild.mjs`](scripts/postbuild.mjs) then makes the ESM
declarations re-export the CommonJS ones and renders `llms.txt` from the
documentation index. Generated `dist` files and `llms.txt` are build output;
edit sources instead. `prepack` builds before npm packaging or publication.

Tests under [`src/tests`](src/tests) cover game, AI, session, facade, and
public API behavior. [`scripts/check-package.mjs`](scripts/check-package.mjs)
installs an npm tarball into temporary consumers to check module resolution,
declarations, rejected invalid calls, and runtime behavior. Release tests
under [`scripts`](scripts/release.test.mjs) use temporary Git repositories.
[`Hook integration tests`](scripts/hooks.test.mjs) install Lefthook in
temporary repositories and check real Git commits. Local hooks lint staged
paths and validate commit messages; CI retains the full checks and validates
Conventional Commit PR titles. See the
[local Git checks](CONTRIBUTING.md#local-git-checks-and-commit-messages) guide.

See [CONTRIBUTING.md](CONTRIBUTING.md) for environment setup, quality checks,
and the API change checklist. See [Publishing to npm](.github/PUBLISHING.md)
for release and publication mechanics.

[Contract tests](src/tests/contracts/contracts.test.ts) include negative consumer
examples marked with `@ts-expect-error`, and [usage scenarios](src/tests/contracts/examples.ts)
use an injected public `TicTacToeConstructor`. Run `yarn ts:check` to validate
these compiler expectations; Vitest alone does not check compiler diagnostics.
The package check also verifies consumer declarations with `skipLibCheck: false`.

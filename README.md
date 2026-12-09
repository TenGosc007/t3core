# t3core

[![npm](https://img.shields.io/npm/v/t3core?label=npm)](https://www.npmjs.com/package/t3core)
[![npm next](https://img.shields.io/npm/v/t3core/next?label=next)](https://www.npmjs.com/package/t3core?activeTab=versions)
[![CI](https://github.com/TenGosc007/t3core/actions/workflows/ci.yml/badge.svg)](https://github.com/TenGosc007/t3core/actions/workflows/ci.yml)
[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](LICENSE)

A framework-independent TypeScript engine for Tic Tac Toe. Use one facade to
create a game, observe its state and manage human or AI turns.

> This README describes the **v2 API**, published as prereleases on the npm
> `next` tag. The `latest` tag still installs 1.x. The v2 API may change between
> prereleases; see the [migration guide](docs/v2-migration.md).
>
> Looking for the CLI? See [t3core-cli](https://github.com/TenGosc007/t3core-cli).

## Key features

- **Three modes**: local PvP, human vs AI, and AI vs AI with `step()` and `run()`.
- **AI engines**: alpha-beta with `easy`, `normal`, `hard` and `expert` presets
  or custom search parameters, a random engine, and your own providers.
- **Setup discovery**: frozen lists, type guards and capability queries for
  building a pre-game screen without casts.
- **Observable state**: frozen, cached snapshots and a `subscribe`/`getSnapshot`
  pair that fits React's `useSyncExternalStore`.
- **Game control**: undo, jumps through move history, restart, stop and
  cancellation of pending AI work.
- **Portable**: ESM and CommonJS, TypeScript declarations, no UI or DOM dependencies.

## Documentation

- [Documentation index](docs/README.md): guides and references in this repository.
- [Custom AI and setup screens](#custom-ai-and-availability): capabilities, variants and difficulty options.
- [AI provider guide](docs/ai-providers.md): implementing and registering your own engine.
- [v2 migration guide](docs/v2-migration.md): breaking changes from 1.x and between v2 prereleases.
- [Changelog](CHANGELOG.md): release notes generated from commit messages.
- [Public exports](src/index.ts): every runtime value and type the package supports.

## Installation

Install the v2 prerelease used by the examples below:

```sh
npm install t3core@next
```

`npm install t3core` installs the 1.x release, which has a different API. TypeScript consumers need
TypeScript 5.4 or newer. ESM and CommonJS are supported; importing the package
requires no DOM, React or Worker globals.

## Human vs AI

```js
import { TicTacToe } from 't3core';

const game = new TicTacToe({
  mode: 'singleplayer',
  variant: 'classic-3x3',
  humanSymbol: 'O',
  ai: { engine: 'alphabeta', difficulty: 'hard', seed: 123 },
});

// render is supplied by your application.
const renderGame = () => render(game.getSnapshot());
const unsubscribe = game.subscribe(renderGame);
renderGame();

await game.start();
const result = await game.playMove(4); // Human move and AI reply.
if (result.status === 'error') console.error(result.error);

await game.restart(); // Clears the board and starts the next game.

// When permanently removing the board:
unsubscribe();
game.dispose();
```

Symbols are fixed to `O` and `X`; `O` starts. With `humanSymbol: 'X'`, `start()`
performs the AI opening. Construction performs no moves, so subscribe before
starting. A human move ending the game does not trigger an AI reply.

Only `classic-3x3` is currently implemented. Omitted AI configuration selects
alpha-beta at `normal` difficulty. The alpha-beta levels, easiest first:

| Difficulty | Search | Random moves | Plays like |
| --- | --- | --- | --- |
| `easy` | 1 ply | 30% | Takes a winning move, doesn't look ahead to block |
| `normal` (default) | 2 plies | 15% | Wins and blocks immediate threats |
| `hard` | 4 plies | 10% | Strong, still beatable |
| `expert` | full | none | Unbeatable on 3×3; varies among equally good moves |

`AI_DIFFICULTIES` lists these alpha-beta presets in this order. For a setup
screen, read the levels of the selected engine and variant from
`TicTacToe.getCapabilities({ variant }).aiEngines`, and check a saved or typed
preset with `isAIDifficulty(value)` before passing it to the constructor.

`difficulty: 'custom'` sets the search yourself instead of a preset. Omitted
values use the `normal` preset; `getCapabilities()` reports the accepted ranges
as `customParameters`:

```js
const game = new TicTacToe({
  mode: 'singleplayer',
  ai: { difficulty: 'custom', custom: { maxDepth: 3, mistakeRate: 0.05 } },
});
```

| Parameter | Range on `classic-3x3` | Default | Meaning |
| --- | --- | --- | --- |
| `maxDepth` | integer 1–9 | 2 | Plies searched; 9 is a full search |
| `mistakeRate` | 0–1 | 0.15 | Probability of a random move |

`custom` is not part of `AI_DIFFICULTIES`, which stays ordered by strength.
Show it as an extra choice when the engine's `customParameters` is not `null`.
The random engine takes `{ engine: 'random', seed?: number }`, with no difficulty.
Seeds must be finite numbers. Restart preserves the engine's RNG sequence;
create a fresh instance with the same seed to replay it from the beginning.

## PvP

```js
const game = new TicTacToe({ mode: 'pvp' });
await game.start();
await game.playMove(4); // O
await game.playMove(0); // X
// Subscribe and dispose as in the example above.
```

## AI vs AI

```js
const game = new TicTacToe({
  mode: 'aivsai',
  aiPlayers: [
    { engine: 'alphabeta', difficulty: 'hard', seed: 1 }, // O
    { engine: 'random', seed: 2 },                        // X
  ],
});

await game.step(); // One move; no start() required.
const result = await game.run(); // Remaining moves to a terminal result.
if (result.status === 'success') console.log(result.value); // Win or draw.
game.dispose();
```

Omitting `aiPlayers` gives two alpha-beta players at `normal` difficulty, the
same as `aiPlayers: [{}, {}]`: `new TicTacToe({ mode: 'aivsai' })`.

The instance exposes only its mode's actions, in both JavaScript and TypeScript.
Options typed as `TicTacToeOptions`, with the mode chosen at runtime, return a
union of instance types; narrow it with `game.mode`. Options typed as
`HumanOptions` (PvP or singleplayer) return a `HumanInstance`, which always has
`start()` and `playMove()`:

```ts
import { TicTacToe, type HumanOptions } from 't3core';

const options: HumanOptions = vsComputer ? { mode: 'singleplayer' } : { mode: 'pvp' };
const game = new TicTacToe(options); // HumanInstance
await game.start();
```

## Observe and control a game

`getSnapshot()` and `subscribe(callback)` are stable, bound functions. The full
snapshot is frozen and cached until a state change. Repeated reads return the
same reference. A phase change preserves the board, legal-moves, moves and
undo-target references.
Subscription registration does not notify immediately; render once explicitly.
Each registration returns independent, idempotent cleanup.

| Snapshot data | Purpose |
| --- | --- |
| `board`, `currentPlayer`, `gameStatus` | Frozen position, current O/X symbol, running/win/draw result |
| `phase` | `idle`, `human-turn`, `ai-ready`, `ai-thinking`, `paused`, `finished`, `error`, `disposed`; narrowed by mode |
| `canPlay`, `legalMoves` | Human input availability and legal zero-based indices |
| `mode`, `humanSymbol`, `variant` | Mode, human symbol or null, and resolved variant descriptor |
| `movesCount`, `canUndo`, `error` | Moves in the current position, undo availability, serializable AI failure or null |
| `moves` | Frozen `{ player, position }` entries that produced the current position, oldest first |
| `undoTargets` | Ascending `movesCount` values that `undoTo()` can restore; the last one is the `undo()` target |

Board cells are row-major. An empty cell holds a one-based numeric label
(`index + 1`), and an occupied cell holds `'O'` or `'X'`. Every action, legal
move and event position uses the zero-based index, so test emptiness with
`typeof field === 'number'` rather than comparing the label with the index.

Show a thinking indicator when `phase === 'ai-thinking'`, and disable input
unless `canPlay` is true. Subscribers see the human move with `ai-thinking`,
then the AI reply with `human-turn` or `finished`. A snapshot is published before
its gameplay event.

In singleplayer, `playMove()` resolves only after the AI reply. For feedback on
the human move itself, such as a sound, listen to `on('move')`, which fires
before the AI starts. Built-in 3×3 calculations usually finish within a frame,
so an indicator shown for every `ai-thinking` snapshot can flicker. Show it only
after a short delay, and clear the timer when the phase changes; the game is
not slowed down and no timer outlives the turn. Future costly providers will
need background execution or cooperative scheduling.

| Method | Behavior |
| --- | --- |
| `start()` / `playMove(index)` | Start/resume and human input in PvP/singleplayer |
| `step()` / `run()` | One AI move or autoplay in AI-vs-AI |
| `restart()` | Cancel old work, clear history and start human-driven modes; AI-vs-AI returns to `ai-ready` |
| `stop()` | Synchronously pause while preserving the board; resume through start/step/run |
| `undo()` | Synchronously restore one ply in PvP/AI-vs-AI or the last human decision including its AI reply |
| `undoTo(movesCount)` | Synchronously restore any position listed in `undoTargets`, with one notification |
| `dispose()` | Permanently close, cancel work, release AI resources and remove listeners |
| `getSnapshot()` / `snapshot` | Read the same complete session snapshot |
| `board`, `currentPlayer`, `gameStatus`, `movesCount`, `mode` | Convenient read-only accessors |
| `subscribe(callback)` | Observe all snapshot changes, including phase-only changes |
| `on(event, handler)` / `off(event, handler)` | Optional gameplay effects; use the same handler reference for removal |

Repeated start on an active or finished game succeeds without replaying turns.
Undo cancels a pending reply, clears an AI error when history permits, preserves
pause and never starts AI. An AI opening alone cannot be undone. Stop/restart/undo
retain engine resources; dispose releases them once. The final snapshot remains
readable after disposal, while later actions refuse with `disposed`.

Events are `move: { player, position }`, `turn: { player }`,
`ai-thinking: { player }`, and `finished: { result }`. They describe gameplay;
snapshot subscriptions supply render state.

### Move history

`snapshot.moves` lists the moves that produced the current position, with the
same `{ player, position }` shape as the `move` event. The latest move is
`moves.at(-1)`, and replaying `moves.slice(0, n)` gives the position after `n`
moves. Undone moves are not listed. Read history from the snapshot rather than
recording notifications, because notifications can skip intermediate positions.

`snapshot.undoTargets` lists the positions that undo can restore, as move counts.
PvP and AI-vs-AI list every earlier position. Singleplayer lists only positions
where the human is to move, so an AI opening alone cannot be undone.
`undoTo(movesCount)` restores one of them in a single step:

```js
const { moves, undoTargets } = game.getSnapshot();
// Render one history entry per target; selecting one calls undoTo:
if (undoTargets.length > 0) game.undoTo(undoTargets[0]); // Earliest restorable position.
```

`undoTo()` follows the same rules as `undo()`: it cancels pending work, clears an
AI error, preserves pause and never starts AI. A target that is not listed,
including the current position, is refused with `invalid_undo_target` without
cancelling anything. Redo is not available; a new move replaces undone moves.

A win result lists every line its final move completed, as zero-based cell
indices: `{ status: 'win', winner: 'O', lines: [[0, 4, 8]] }`. One move can
complete two lines, so highlight `gameStatus.lines.flat()`.

## Action results and errors

```js
const result = await game.playMove(4);
switch (result.status) {
  case 'success': break; // value is undefined; run() supplies a terminal result.
  case 'rejected': console.log(result.reason); break; // busy, invalid_index, etc.
  case 'aborted': break; // Newer work superseded this operation.
  case 'error': console.error(result.error.code, result.error.message); break;
}
```

| Method | Return type | Possible refusal reasons |
| --- | --- | --- |
| `start()` | `Promise<StartResult>` | `busy`, `session_error`, `disposed` |
| `playMove(index)` | `Promise<PlayMoveResult>` | `not_started`, `paused`, `game_finished`, `busy`, `invalid_index`, `already_selected`, `illegal_move`, `session_error`, `disposed` |
| `step()` | `Promise<StepResult>` | `game_finished`, `busy`, `session_error`, `disposed` |
| `run()` | `Promise<RunResult>` | `busy`, `session_error`, `disposed` |
| `restart()` | `Promise<RestartResult>` | `disposed` |
| `stop()` | `StopResult` | `disposed` |
| `undo()` | `UndoResult` | `no_history`, `disposed` |
| `undoTo(movesCount)` | `UndoToResult` | `no_history`, `invalid_undo_target`, `disposed` |
| `dispose()` | `void` | None; repeated disposal is safe. |

Success contains `value: undefined`, except `run()`, whose value is a win or draw.
Repeating `run()` after completion returns the existing terminal result without
notifications. Restart and a valid undo or undoTo cancel pending work instead of refusing
with `busy`. Stop and undo can report `aborted` when a reentrant callback
supersedes them; neither runs AI or returns an AI error. A move, step or run
called from a subscriber waits until the current move's events are delivered.

Ordinary refusals do not enter the error phase.
AI failures are data and also appear in the snapshot.
The error phase blocks new moves until restart or a valid undo. Constructor
validation failures and application callback exceptions still throw; applied
moves are not rolled back when a callback throws.

Stop, restart, valid undo and disposal signal cancellation immediately. Old
actions settle as `aborted` even if a provider ignores its signal or never
resolves. Late answers cannot alter the current game. Signals cannot preempt
synchronous JavaScript.

## Custom AI and availability

```js
const capabilities = TicTacToe.getCapabilities({ variant: 'classic-3x3' });
console.log(capabilities.modes, capabilities.aiEngines);
```

This returns frozen metadata without creating strategies or initializing AI.
A setup screen can offer its choices in order: a mode from `SESSION_MODES`,
then the variants for that mode, then the engines and difficulties for that
variant. `getVariants({ mode })` lists every variant for PvP and only variants
with a compatible engine for AI modes. Its IDs are typed as `VariantId`, so a
selection needs no guard:

```js
for (const variant of TicTacToe.getVariants({ mode: 'singleplayer' })) {
  const { aiEngines } = TicTacToe.getCapabilities({ variant: variant.id });
  console.log(variant.rows, variant.columns, aiEngines.map((engine) => engine.difficulties));
}
```

Each engine entry also reports `acceptsSeed`, for showing a seed field, and
`customParameters`, the ranges of a custom difficulty on that variant or `null`.
Configure each AI player from its selected engine entry:

```js
import { SESSION_MODES, TicTacToe } from 't3core';

const mode = SESSION_MODES[2]; // 'aivsai', chosen from the list
const [variant] = TicTacToe.getVariants({ mode });
const { aiEngines } = TicTacToe.getCapabilities({ variant: variant.id });
const engine = aiEngines.find(({ id }) => id === 'alphabeta');
// Offer engine.difficulties (presets, easiest first), plus 'custom' when
// engine.customParameters is not null, and a seed field when engine.acceptsSeed.
const game = new TicTacToe({
  mode,
  variant: variant.id,
  aiPlayers: [
    { engine: 'alphabeta', difficulty: 'expert' },
    { engine: 'alphabeta', difficulty: 'custom', custom: { maxDepth: 3 }, seed: 7 },
  ],
});
```

Register your own `AIProvider<'engine-id', Options>` through `aiProviders` and
select it with `ai.engine` or either `aiPlayers` entry. Options are tied to the
registered engine ID. See the [provider guide](docs/ai-providers.md) for the full
contract, simulation rules, cancellation, failures and cleanup.

The runtime exports are `TicTacToe`, `AIProviderError`, and frozen enumerations
for listing choices and validating external input, each with a type guard:

| List | Guard | Values |
| --- | --- | --- |
| `SESSION_MODES` | `isSessionMode` | Play modes; `getCapabilities({ variant }).modes` lists those a variant supports |
| `VARIANT_IDS` | `isVariantId` | Implemented variants; check before `getCapabilities()`, which throws for unknown IDs. `getVariants({ mode })` lists those a mode supports |
| `PLAYER_SYMBOLS` | `isPlayerSymbol` | `O` and `X`, in turn order |
| `AI_DIFFICULTIES` | `isAIDifficulty` | Alpha-beta presets, easiest first; not `custom` |
| `SESSION_PHASES` | `isSessionPhase` | Snapshot phases |
| `REJECTION_REASONS` | `isRejectionReason` | Action refusal reasons |

A value that passes its guard can go to the constructor without a cast:

```js
import { TicTacToe, isAIDifficulty, isPlayerSymbol, isVariantId } from 't3core';

const game = new TicTacToe({
  mode: 'singleplayer',
  variant: isVariantId(saved.variant) ? saved.variant : 'classic-3x3',
  humanSymbol: isPlayerSymbol(saved.symbol) ? saved.symbol : 'O',
  ai: { difficulty: isAIDifficulty(saved.difficulty) ? saved.difficulty : 'normal' },
});
```

Configuration, instances, snapshots, domain data, action results, events, rules and provider
contracts are `export type` entries in [src/index.ts](https://github.com/TenGosc007/t3core/blob/main/src/index.ts). Internal
classes and source paths are not supported consumer imports.

## Framework integration

The core has no UI dependency. Its bound `subscribe` and stable `getSnapshot`
provide the external-store contract needed by React's `useSyncExternalStore`.
Create one instance per mounted board. A reusable effect cleanup should call
`stop()` so React Strict Mode can resume the same instance; its permanent owner
calls `dispose()`. Selectors and a dedicated `t3core/react` entry remain future
work; this change adds no framework hooks.

For SSR, retain a suitable initial snapshot as `getServerSnapshot`. Pass plain
snapshot data across server/client boundaries, never game class instances.
Create browser-side instances in the client; avoid shared module-level games.

Larger boards, actual Worker/WASM execution and framework adapters remain
outside this 3×3 implementation.

## Contributing

See [CONTRIBUTING.md](https://github.com/TenGosc007/t3core/blob/main/CONTRIBUTING.md)
for setup, checks and package verification, and
[ARCHITECTURE.md](https://github.com/TenGosc007/t3core/blob/main/ARCHITECTURE.md)
for module responsibilities. Please follow the
[Code of Conduct](CODE_OF_CONDUCT.md) and report vulnerabilities as described in
the [security policy](SECURITY.md), not in public issues.

## License

t3core is licensed under the [ISC License](LICENSE).

# AI providers

Add your own AI engine as a provider: register it per game through
`aiProviders`, then select it with `ai.engine`. Built-in IDs are `alphabeta`,
`mcts` and `random` and cannot be replaced. A provider lists the complete variant IDs it
supports, not board dimensions, because future variants may differ in win length.

## Discover available engines

```ts
import { TicTacToe } from 't3core';

const capabilities = TicTacToe.getCapabilities({ variant: 'classic-3x3' });
console.log(capabilities.variant); // Dimensions, winLength, lineRule, drawRule, smallBoards and markLimit.
console.log(capabilities.modes); // pvp, singleplayer, aivsai, remote.
console.log(capabilities.defaultAIEngine); // alphabeta.
console.log(capabilities.aiEngines); // IDs, versions, difficulties and option metadata.
```

`TicTacToe.getVariants({ mode, aiProviders })` lists the variants a mode can
use. A variant appears for `singleplayer` and `aivsai` when at least one engine,
built-in or registered, lists it in `supportedVariants`.

Pass `aiProviders` to include custom providers in these queries. They return
frozen metadata, validate provider metadata, and never call `validateOptions`
or `create`. Unknown variants throw. A variant without compatible engines
reports only `pvp` and `remote`, an empty engine list and `defaultAIEngine: null`.

Invalid metadata throws `TypeError` that names the provider's position in
`aiProviders`, its ID when that is valid, and the first invalid field, for
example `Invalid AI provider metadata in aiProviders[1] (deep): version must be
a nonempty string.` A reused ID throws
`Duplicate AI provider ID deep in aiProviders[1].`, including the IDs of the
built-in engines, `alphabeta`, `mcts` and `random`.

## Implement a provider

This small example chooses the first or last legal move. It demonstrates typed
configuration without introducing a search algorithm or background execution.

```ts
import { TicTacToe } from 't3core';
import type { AIProvider } from 't3core';

const choice: AIProvider<'choice', { prefer: 'first' | 'last' }> = {
  id: 'choice',
  version: '1.0.0',
  supportedVariants: ['classic-3x3'],
  difficulties: [],
  defaultDifficulty: null,
  validateOptions(options) {
    if (typeof options !== 'object' || options === null ||
        !('prefer' in options) ||
        (options.prefer !== 'first' && options.prefer !== 'last')) {
      throw new TypeError('Expected prefer: first or last');
    }
    return { prefer: options.prefer };
  },
  create({ prefer }) {
    return {
      async calculateMove(input, { signal }) {
        if (signal.aborted) throw new Error('Request cancelled');
        const moves = input.rules.getLegalMoves(input.board, input.aiSymbol, input.lastMove);
        const index = prefer === 'first' ? moves[0] : moves[moves.length - 1];
        if (index === undefined) throw new Error('No legal moves');
        return index;
      },
      dispose() {}, // Release resources here when this provider owns any.
    };
  },
};

const game = new TicTacToe({
  mode: 'aivsai',
  aiProviders: [choice],
  aiPlayers: [
    { engine: 'choice', prefer: 'last' }, // O
    { engine: 'alphabeta', difficulty: 'hard', seed: 1 }, // X
  ],
});
const result = await game.run();
console.log(result);
game.dispose();
```

Snapshots and summaries describe a player of your engine as `external`, with
the engine ID in `provider`. `configuration` reports the settings your metadata
declares: the difficulty, the parameters in `customParameters`, and the seed when
`acceptsSeed` is `true`. Other options are never included; see
[AI players](summarize-a-game.md#ai-players).

Keep the literal engine ID in the provider's generic type so TypeScript can
infer the corresponding options. For separately annotated configurations use
`AIConfig<readonly [typeof choice]>` or `TicTacToeOptions<readonly [typeof choice]>`.
The declarations require TypeScript 5.4 or newer (`NoInfer` and const generics).
JavaScript callers still receive runtime validation.

`validateOptions(unknown)` returns normalized, typed options, without allocating
resources. Each provider validates its own fields and defaults; it should copy
mutable option data it retains. The catalog checks engine compatibility and
difficulty membership first, supplying `defaultDifficulty` when omitted.
An engine with no difficulty profiles uses `[]` and `null`; the catalog then
removes an explicit `difficulty: undefined` before validation. List
`difficulties` from easiest to strongest, as the built-in alpha-beta provider
does, so a setup screen can show them in order without knowing the engine.

When validation fills defaults, declare the caller input as a third generic so
configurations may omit those fields while `create()` keeps the normalized type:
`AIProvider<'deep', { depth: number }, { depth?: number }>`. The input type
defaults to the options type. Leave the type-only `~types` member unset.
Both AI-vs-AI configurations are validated before either factory runs.

Optional metadata fields let a setup screen render engine options without
knowing the engine:

| Field | Meaning | Capabilities |
| --- | --- | --- |
| `acceptsSeed` | The options accept a finite numeric `seed`. | `acceptsSeed: boolean`; `false` when omitted. |
| `customParameters` | Numeric parameters of a custom difficulty, keyed by supported variant ID, then by option name. Each `AIParameterSpec` has `type` (`integer` or `number`), inclusive `min` and `max`, and a `default` within them. | `customParameters` for the queried variant, or `null` when the provider has no entry for it. |
| `algorithm` | Name of the search algorithm, shared by engines that implement the same one. | The name, or `null` when omitted. |
| `implementation` | Language the engine is written in, such as `typescript` or `rust`. | The language, or `null` when omitted. |

```ts
// Spread into a provider such as `choice` above.
const optionMetadata: Pick<AIProvider, 'acceptsSeed' | 'customParameters'> = {
  acceptsSeed: false,
  customParameters: {
    'classic-3x3': { depth: { type: 'integer', min: 1, max: 9, default: 2 } },
  },
};
```

These fields are metadata only: `validateOptions` still validates every option
it accepts. The catalog validates them when a game or query is built, copies
and freezes them. A malformed entry, or an entry for a variant missing from
`supportedVariants`, throws `TypeError`.

`create(options)` is synchronous and must return a fresh, privately owned
`AIStrategy` for each AI player and session. Initialize expensive resources
lazily in `calculateMove`; the constructor performs no calculations.
If construction fails after creating another player, that player's resources
are disposed before the original exception is rethrown; a cleanup exception
is reported as uncaught (rethrown in a microtask). A factory must clean up
its own partially allocated resources if it throws before returning them.

### Custom difficulty

An engine with a `customParameters` entry for the variant accepts
`difficulty: 'custom'` with a `custom` object, even though `custom` is not in
`difficulties`. The catalog validates that object before `validateOptions`:

- unknown parameter names, and values that are not finite numbers (or not
  integers for `integer`), throw `TypeError`;
- values outside `min`–`max` throw `RangeError`;
- omitted or `undefined` values take the parameter's `default`.

`validateOptions` then receives `{ difficulty: 'custom', custom }` with a
frozen value for every parameter. For such an engine `custom` is reserved:
passing it with another difficulty throws `TypeError`. The name `custom` is
reserved in every provider's `difficulties`, so metadata listing it is rejected.
Declare the caller input type, for example
`AIProvider<'tuned', Options, { difficulty?: 'normal' | 'custom'; custom?: { depth?: number } }>`.

## Calculation, cancellation and ownership

`calculateMove(input, request)` returns `Promise<number>` with a zero-based legal
move index. The frozen input contains the board, O/X symbols, current status,
variant descriptor, `lastMove`, the whole `moves` list and stateless `GameRules`. Simulate on a private board copy,
using `getLegalMoves`, `isLegalMove` and `getStatus`; never mutate the input.
`getStatus` applies the variant's `drawRule`, so on the larger boards it reports
a draw before the board is full.
The session validates the returned move through the same Game rules as human
input. A human move against the rules is `rejected` with the reason, for example
`wrong_small_board`; an invalid AI
answer produces `error/illegal_ai_move`.

On `ultimate-9x9` the last move decides where the next one may go. There,
`isLegalMove` and `getLegalMoves` throw `TypeError` for a position with symbols
when you omit `lastMove`; during a simulation, pass the move simulated last.

On the vanishing variants a simulated move also removes a symbol: when the
player already has `variant.markLimit` symbols, clear the cell of the oldest one, which
is their `markLimit`-th latest move in `moves`, and then place the new symbol.
`replayBoard(variant, [...input.moves, move])` does both. `getStatus` reports a draw by
repetition only when you pass it the whole list of moves as the second argument.

Each calculation receives a distinct `AbortSignal`. Stop, restart, valid undo
and disposal abort the active request and settle the old action as
`aborted`. A completed request's signal is not subsequently aborted. Remove
abort listeners when the request completes. Cancellation must stop or discard
the provider's own work; it does not destroy the strategy, which can be reused
immediately by a new request. Tag background requests so late responses cannot
resolve a newer calculation. The session also ignores late results and failures
when a provider ignores its signal.

The session owns strategies and calls `dispose()` once when closing permanently.
Stop/restart/undo retain them, including their RNG sequence and loaded resources.
Dispose must release Workers, listeners and other owned resources. All players
are cleaned up even if one cleanup throws. `dispose()` on the game never throws:
each cleanup exception is reported as uncaught (rethrown in a microtask).

Throw `AIProviderError('ai_initialization_failed', message)` from lazy
initialization, or `AIProviderError('ai_timeout', message)` when the provider's
search budget expires without a usable answer. Sessions return a serializable
error action and publish its code/message. Sessions recognize the error by its
`name` and `code`, so it keeps its code when your provider loads another copy of
t3core, such as the CommonJS build while the application uses the ES module
build. Other calculation failures use `ai_failed`, as does an `AIProviderError`
with any other code. A synchronous throw from `calculateMove` counts as a
rejection. The core sets no time limit on a calculation; time budgets belong
to the provider.

Signals and promises cannot preempt synchronous JavaScript or WebAssembly. The
[Rust engine](rust-engines.md) shows a provider that loads a WebAssembly module
in its first calculation; it runs on the main thread. Worker execution remains
future work. `GameRules` contains functions and cannot be structured-cloned
into a Worker; a future provider bridge must transfer plain position data and
select its matching rules inside the worker. WASM may run inside that worker.
No worklet is needed for the current built-in engines: their alpha-beta presets
stay within a few tens of milliseconds on 5×5 and 7×7 and within about 0.1 s on
15×15, on ultimate 9×9 and where symbols vanish, and the deepest custom
alpha-beta search within about a quarter of a second. The `mcts` engine also
yields to the event loop between slices of work and checks its signal there, so
a long calculation keeps the page responsive and ends soon after cancellation.

## Test with a controlled provider

A provider whose requests wait for the test makes AI turns deterministic:
wins, losses, failures and races need no seed and no timer. This provider
stores each request and answers only when the test calls `respond()`, with the
first legal move, or `fail()`. It counts the requests that the session aborts,
so a test can check that `stop()`, `restart()`, an undo or `dispose()` cancels
pending work.

```ts
import assert from 'node:assert/strict';
import { TicTacToe } from 't3core';
import type { AIInput, AIProvider } from 't3core';

type Request = {
  input: AIInput;
  resolve: (cell: number) => void;
  reject: (error: Error) => void;
};

/** An AI that answers only when the test calls respond() or fail(). */
export function createControlledAI() {
  const pending: Request[] = [];
  const waiters: Array<() => void> = [];
  let aborted = 0;

  const provider: AIProvider<'controlled'> = {
    id: 'controlled',
    version: '1.0.0',
    supportedVariants: ['classic-3x3'],
    difficulties: [],
    defaultDifficulty: null,
    validateOptions: () => ({}),
    create: () => ({
      calculateMove: (input, { signal }) => new Promise<number>((resolve, reject) => {
        const finish = () => signal.removeEventListener('abort', onAbort);
        const request: Request = {
          input,
          resolve: (cell) => { finish(); resolve(cell); },
          reject: (error) => { finish(); reject(error); },
        };
        const onAbort = () => {
          const index = pending.indexOf(request);
          if (index !== -1) pending.splice(index, 1);
          aborted += 1;
          request.reject(new Error('Request cancelled'));
        };
        if (signal.aborted) return onAbort();
        signal.addEventListener('abort', onAbort);
        pending.push(request);
        for (const wake of waiters.splice(0)) wake();
      }),
      dispose() {},
    }),
  };

  /** Resolves when at least one request is waiting for an answer. */
  const requested = () => pending.length > 0
    ? Promise.resolve()
    : new Promise<void>((resolve) => { waiters.push(resolve); });

  const next = async () => {
    await requested();
    const request = pending.shift();
    if (request === undefined) throw new Error('No pending AI request');
    return request;
  };

  return {
    provider,
    requested,
    get pending() { return pending.length; },
    get aborted() { return aborted; },
    /** Answers the oldest request with its first legal move. */
    async respond() {
      const { input, resolve } = await next();
      const [cell] = input.rules.getLegalMoves(input.board, input.aiSymbol, input.lastMove);
      if (cell === undefined) throw new Error('No legal moves');
      resolve(cell);
    },
    async fail(error: Error) {
      (await next()).reject(error);
    },
  };
}

// Example: answer one request, then check that disposal aborts the next one.
const ai = createControlledAI();
const game = new TicTacToe({
  mode: 'singleplayer',
  aiProviders: [ai.provider],
  ai: { engine: 'controlled' },
});
await game.start();

const played = game.playMove(4); // O moves; X, the AI, starts thinking.
await ai.respond(); // X plays its first legal move, cell 0.
assert.equal((await played).status, 'success');
assert.equal(game.snapshot.board[0], 'X');

const waiting = game.playMove(8);
await ai.requested();
game.dispose(); // Disposal aborts the pending request.
assert.equal((await waiting).status, 'aborted');
assert.equal(ai.aborted, 1);
assert.equal(ai.pending, 0);
```

- `requested()` resolves when a request is waiting, so the test never sleeps.
  When the AI is to move, `playMove()`, `start()` and `step()` resolve only
  after it answers, so call `respond()` or `fail()` before you await them.
- `fail()` takes the game to the `error` phase, as an engine failure does; see
  [Handle results and errors](handle-results-and-errors.md#ai-failures).
- The abort listener is removed when the request ends, as
  [Calculation, cancellation and ownership](#calculation-cancellation-and-ownership)
  asks, so a finished request leaves no listener on its signal.
- To check for leaks, keep a `WeakRef` to each game, drop your other
  references, and call `gc()` after the pending promise jobs have run, with
  Node.js started with `--expose-gc`. A `WeakRef` target survives the job that
  created it, so wait at least one timer turn before collecting.

[t3core-cli](https://github.com/TenGosc007/t3core-cli/blob/main/src/tests/helpers/controlledAI.ts)
uses a fuller version of this provider in its tests.

## Next steps

- [Build a setup screen](build-a-setup-screen.md): show your engine's difficulties and options.
- [Handle results and errors](handle-results-and-errors.md#ai-failures): how failures reach the application.

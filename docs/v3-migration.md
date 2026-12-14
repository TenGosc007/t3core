# Migrating to 3.0

t3core 3.0 adds three larger boards, four in a row on 5×5, five in a row on
7×7 and Gomoku on 15×15, which end in a draw as soon as nobody can complete a
line. Code written
for 2.x keeps its runtime behavior: `classic-3x3` stays the default and plays
exactly as before, including its AI. The breaking changes are in the
TypeScript types, and in applications that offer every variant the library
lists. Upgrading from 1.x? Follow [Migrating to 2.0](v2-migration.md) first.

## Who is affected

| Change | Affects | Required step |
| --- | --- | --- |
| `VariantId` has three new members | An exhaustive `switch` or `Record` over `VariantId` | [Handle the new variant IDs](#handle-the-new-variant-ids) |
| `VariantDescriptor` has a new required field, `drawRule` | Code that builds a descriptor by hand, for example an `AIInput` in a provider's tests | [Add drawRule to descriptors you build](#add-drawrule-to-descriptors-you-build) |
| `getVariants()` and `VARIANT_IDS` list four variants | Screens that render every listed variant on a fixed 3×3 grid | [Size the board from the variant](#size-the-board-from-the-variant) |
| Alpha-beta provider version is `2.1.0` | Code that stores or compares provider versions | [AI providers and versions](#ai-providers-and-versions) |
| `mcts` is a built-in engine ID | A provider registered with `id: 'mcts'` | [AI providers and versions](#ai-providers-and-versions) |
| `RejectionReason` and `REJECTION_REASONS` have a new member, `disabled`, which `StopResult`, `UndoResult` and `UndoToResult` include | An exhaustive `switch` over refusal reasons or over these results | [Handle the disabled refusal](#handle-the-disabled-refusal) |
| `SessionSnapshot` has three new required fields: `settings`, `players` and `timing` | Code that builds snapshot objects by hand, for example in tests or mocks | [Add the new snapshot fields](#add-the-new-snapshot-fields) |
| `PvpOptions`, `SinglePlayerOptions`, `AivsAiOptions` and `HumanOptions` are unions, so that `timing: true` requires `undo: false` and `pause: false` | An `interface` that extends one of them | [Extend option types with a type alias](#extend-option-types-with-a-type-alias) |
| The package ships ES2020 syntax | A browser build that does not transpile `node_modules` and targets browsers without ES2020 support | [Transpile for older browsers](#transpile-for-older-browsers) |

Applications that never pass `variant` and use no types mentioned above need
no changes.

## Handle the new variant IDs

`VariantId` is now `'classic-3x3' | 'four-in-row-5x5' | 'five-in-row-7x7' | 'gomoku-15x15'`,
and `VARIANT_IDS` lists them in that order. TypeScript reports exhaustive switches
and `Record<VariantId, ...>` objects that miss the new IDs:

```ts
import type { VariantId } from 't3core';

// 2.x, now a compile error because three IDs are missing:
// const labels: Record<VariantId, string> = { 'classic-3x3': '3×3' };

// 3.0
const labels: Record<VariantId, string> = {
  'classic-3x3': '3×3',
  'four-in-row-5x5': '5×5, four in a row',
  'five-in-row-7x7': '7×7, five in a row',
  'gomoku-15x15': 'Gomoku 15×15',
};
```

`isVariantId()` now accepts the new IDs, so saved settings that name them are
valid. Settings saved by 2.x still pass the guard unchanged.

## Add drawRule to descriptors you build

`VariantDescriptor` has a required `drawRule` field. It is `'full-board'` for
`classic-3x3`, which draws only when every cell is occupied, and
`'no-winnable-line'` for the larger boards. Descriptors returned by the library
already include it; add it where you build one yourself:

```ts
import type { VariantDescriptor } from 't3core';

// 2.x, now a compile error because drawRule is missing:
// const classic: VariantDescriptor = {
//   id: 'classic-3x3', rows: 3, columns: 3, winLength: 3, lineRule: 'at-least',
// };

// 3.0
const classic: VariantDescriptor = {
  id: 'classic-3x3', rows: 3, columns: 3, winLength: 3, lineRule: 'at-least', drawRule: 'full-board',
};
```

Prefer `TicTacToe.getCapabilities({ variant }).variant`, which always matches
the installed version, over a hand-written descriptor.

## Size the board from the variant

A setup screen built on `getVariants()` lists `four-in-row-5x5`,
`five-in-row-7x7` and `gomoku-15x15` without code changes. Before you show them, make the board
and the AI options follow the selected variant:

- Lay out `snapshot.board` with `snapshot.variant.columns` cells per row; it
  has `rows × columns` cells, 25 on 5×5, 49 on 7×7 and 225 on 15×15.
- Highlight `gameStatus.lines.flat()`: a line has `variant.winLength` cells,
  and a run longer than that is reported as each overlapping line.
- Expect a draw while some cells are still empty: `phase` is `finished` and
  `legalMoves` is empty, so disable input as before.
- Read the custom difficulty ranges per variant from
  `getCapabilities({ variant }).aiEngines`; `maxDepth` goes up to 9 on
  `classic-3x3` and `four-in-row-5x5`, to 6 on `five-in-row-7x7` and to 4 on
  `gomoku-15x15`.

To keep offering only the classic board, filter the list:

```ts
import { TicTacToe } from 't3core';

const variants = TicTacToe.getVariants({ mode: 'singleplayer' })
  .filter((variant) => variant.id === 'classic-3x3');
```

See [Render a game](render-a-game.md#the-board) and
[Build a setup screen](build-a-setup-screen.md).

## Handle the disabled refusal

`stop()` returns `{ status: 'rejected', reason: 'disabled' }` in a game created
with `pause: false`, and `undo()` and `undoTo()` in a game created with
`undo: false`. Games that do not set these options never return it, but
TypeScript reports an exhaustive `switch` over `RejectionReason`, or over the
reasons of these results, that misses it:

```ts
import type { UndoResult } from 't3core';

function undoMessage(result: UndoResult): string {
  switch (result.status) {
    case 'success': return '';
    case 'aborted': return '';
    case 'rejected':
      switch (result.reason) {
        case 'no_history': return 'Nothing to undo';
        case 'disposed': return 'The game is closed';
        // 3.0: a game created with undo: false.
        case 'disabled': return 'This game does not allow undo';
      }
  }
}
```

`REJECTION_REASONS` lists `disabled` last, and `isRejectionReason('disabled')`
returns `true`.

## Add the new snapshot fields

Every snapshot has three new fields: `settings` with the game's `undo`,
`pause` and `timing` options, `players` with the configuration of each AI
player, and `timing`, which is `null` unless the game measures time. Snapshots
from the library always include them. Where you build a `SessionSnapshot`
yourself, add these properties; the values are the defaults of a PvP game:

```ts
settings: { undo: true, pause: true, timing: false },
players: { O: null, X: null },
timing: null,
```

Reading a snapshot from a real game, for example
`new TicTacToe({ mode: 'pvp' }).getSnapshot()`, keeps test data in step with
future releases. See [Render a game](render-a-game.md#snapshot-fields).

## Extend option types with a type alias

The constructor options now include `undo`, `pause` and `timing`, and their
types are unions of the allowed combinations. An interface cannot extend a
union, so TypeScript reports `An interface can only extend an object type or
intersection of object types with statically known members`. Use a type
alias with an intersection instead:

```ts
import type { PvpOptions } from 't3core';

// 2.x, now a compile error:
// interface LabeledOptions extends PvpOptions { readonly label: string }

// 3.0
type LabeledOptions = PvpOptions & { readonly label: string };
```

## Transpile for older browsers

The bundles in `dist/` are ES2020 instead of ES2016: `async`/`await`, object
spread, optional chaining and `??` are no longer downleveled, which makes the
package smaller and faster. Node.js 18, the minimum supported version, and
every evergreen browser run ES2020 natively. An application that still
supports browsers without it, and that does not transpile its dependencies,
adds `t3core` to the packages its build transpiles, for example through
Babel's `include` or Vite's `build.target`. `package.json` also declares
`"sideEffects": false`, so a bundler can drop the module when nothing from
it is used.

## AI providers and versions

- The built-in alpha-beta provider reports version `2.1.0`, up from `2.0.0`.
  It plays `classic-3x3` exactly as before; the version records the new
  boards. Random stays at `1.0.0`.
- The new built-in engine `mcts` reserves its ID. A provider of yours
  registered with `id: 'mcts'` now throws `Duplicate AI provider ID`; rename it.
- `getCapabilities().aiEngines` lists `alphabeta`, `mcts` and `random`, then
  your providers. Screens that read the list pick the new engine up without
  code changes.
- Every built-in engine supports every variant. Your own providers are not
  offered for the new boards until they list them in `supportedVariants`.
- On the larger boards, `input.rules.getStatus()` returns `{ status: 'draw' }`
  as soon as no line can be completed. A provider that simulates until the
  board is full should stop at any terminal status instead.

See [AI providers](ai-providers.md).

## New in 3.0

- `summarizeGame()` and the `undo`, `pause` and `timing` options: game
  summaries for result screens and rankings, with optional move timing:
  [Summarize a game](summarize-a-game.md).
- `replayBoard()`: the board after any number of moves, for history previews
  and saved games: [Move history](control-a-game.md#move-history).

- The `four-in-row-5x5`, `five-in-row-7x7` and `gomoku-15x15` boards with early draws:
  [Play in each mode](game-modes.md#board-variants).
- Alpha-beta presets and custom ranges for the larger boards:
  [Configure the AI](configure-the-ai.md#on-the-larger-boards).
- The `mcts` engine: plain and hybrid Monte Carlo tree search on every board,
  which keeps the page responsive while it calculates:
  [Configure the AI](configure-the-ai.md#monte-carlo-tree-search).

## Next steps

- [Play in each mode](game-modes.md): board variants and early draws.
- [Configure the AI](configure-the-ai.md): difficulty on the larger boards.

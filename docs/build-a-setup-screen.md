# Build a setup screen

A pre-game screen offers choices in order: the mode, then a board variant for
that mode, then an engine, difficulty and options for each AI player. t3core
supplies every list, so the screen needs no hard-coded values and passes the
selection to the constructor without casts.

```text
mode → variant → [each AI player] engine → difficulty or custom → seed
```

## 1. Modes

`SESSION_MODES` lists `pvp`, `singleplayer`, `aivsai` and `remote`. Offer `remote`
only when your application can [connect two devices](play-over-a-network.md). Show the modes a
variant supports from `getCapabilities({ variant }).modes`: a variant without
any compatible AI engine supports only `pvp` and `remote`.

## 2. Variants for the mode

`TicTacToe.getVariants({ mode })` lists every variant for `pvp` and `remote` and only the
variants with a compatible engine for the AI modes. Each entry is the frozen
variant descriptor (`id`, `rows`, `columns`, `winLength`, `lineRule`,
`drawRule`, `smallBoards`, `markLimit`), and its `id` is typed as `VariantId`,
so it needs no guard:

```js
import { TicTacToe } from 't3core';

for (const variant of TicTacToe.getVariants({ mode: 'singleplayer' })) {
  const { aiEngines } = TicTacToe.getCapabilities({ variant: variant.id });
  console.log(variant.rows, variant.columns, aiEngines.map((engine) => engine.id));
}
```

Every mode lists `classic-3x3`, `four-in-row-5x5`, `five-in-row-7x7`,
`gomoku-15x15`, `ultimate-9x9`, `vanishing-3x3`, `vanishing-5x5` and
`vanishing-7x7`, in that order. `smallBoards` is `null` except on
`ultimate-9x9`, whose `winLength` counts both cells and small boards. `markLimit`
is `null` except on the vanishing variants, where a player keeps that many
symbols; it tells `vanishing-5x5` apart from `four-in-row-5x5`. Size the board from `rows` and `columns`, and read the AI options
per variant, because their ranges differ; the lists let a screen pick up future
variants without code changes.

## 3. AI options for each player

`getCapabilities({ variant }).aiEngines` describes every engine compatible
with the variant. Engine IDs are unique; `defaultAIEngine` is `alphabeta`
when it is compatible.

| Field | Use it to |
| --- | --- |
| `id`, `version` | Name the engine and record which behavior version played. |
| `algorithm`, `implementation` | Group engines that share an algorithm and offer their languages, such as `typescript` and `rust`; `null` when a provider omits them. |
| `difficulties` | Offer presets, easiest first; empty for engines without difficulty. |
| `defaultDifficulty` | Preselect a preset, or `null`. |
| `customParameters` | Offer a "custom" choice with fields for each parameter's `type`, `min`, `max` and `default`, or `null`. |
| `acceptsSeed` | Show an optional seed field. |

```js
import { TicTacToe } from 't3core';

const mode = 'aivsai'; // Chosen by the player from SESSION_MODES.
const [variant] = TicTacToe.getVariants({ mode });
const { aiEngines } = TicTacToe.getCapabilities({ variant: variant.id });
const engine = aiEngines.find(({ id }) => id === 'alphabeta');
// Offer engine.difficulties, plus 'custom' when engine.customParameters is not
// null, and a seed field when engine.acceptsSeed is true.
const game = new TicTacToe({
  mode,
  variant: variant.id,
  aiPlayers: [
    { engine: 'alphabeta', difficulty: 'expert' },
    { engine: 'alphabeta', difficulty: 'custom', custom: { maxDepth: 3 }, seed: 7 },
  ],
});
```

Capabilities return frozen metadata. They never validate player options,
create engines or start calculations, so a screen can query them freely.

## 4. The human symbol

`PLAYER_SYMBOLS` lists `O` and `X` in turn order. In `singleplayer`, choosing
`X` lets the AI open the game.

## Validate saved or typed values

Settings files, URLs and command-line flags hold untrusted strings. Each list
has a type guard that narrows such a value, so it can reach the constructor
without a cast:

| List | Guard | Values |
| --- | --- | --- |
| `SESSION_MODES` | `isSessionMode` | Play modes |
| `VARIANT_IDS` | `isVariantId` | Implemented variants; check before `getCapabilities()`, which throws for unknown IDs |
| `PLAYER_SYMBOLS` | `isPlayerSymbol` | `O` and `X`, in turn order |
| `AI_ENGINE_IDS` | `isAIEngineId` | Built-in engines; not those from `aiProviders` |
| `AI_DIFFICULTIES` | `isAIDifficulty` | Alpha-beta and MCTS presets, easiest first; not `custom` |
| `SESSION_PHASES` | `isSessionPhase` | Snapshot phases |
| `REJECTION_REASONS` | `isRejectionReason` | Action refusal reasons |
| `ENGINE_ERROR_CODES` | `isEngineErrorCode` | AI failure codes in `error.code` |

```js
import { TicTacToe, isAIDifficulty, isPlayerSymbol, isVariantId } from 't3core';

const game = new TicTacToe({
  mode: 'singleplayer',
  variant: isVariantId(saved.variant) ? saved.variant : 'classic-3x3',
  humanSymbol: isPlayerSymbol(saved.symbol) ? saved.symbol : 'O',
  ai: { difficulty: isAIDifficulty(saved.difficulty) ? saved.difficulty : 'normal' },
});
```

A saved `custom` difficulty is not a preset, so check it separately
(`saved.difficulty === 'custom'`) and pass its parameters as `custom`.

A guarded engine also needs no cast. `random` has no difficulty, so leave it
out for that engine:

```js
import { TicTacToe, isAIDifficulty, isAIEngineId } from 't3core';

const engine = isAIEngineId(saved.engine) ? saved.engine : 'alphabeta';
const difficulty = isAIDifficulty(saved.difficulty) ? saved.difficulty : 'normal';
const game = new TicTacToe({
  mode: 'singleplayer',
  ai: engine === 'random' ? { engine } : { engine, difficulty },
});
```

### Look up one variant

To show the board size of a saved or typed variant, read its descriptor from
`getCapabilities()`. Check the ID first: `getCapabilities()` throws
`RangeError` for an unknown variant.

```js
import { TicTacToe, isVariantId } from 't3core';

function variantSize(id) {
  if (!isVariantId(id)) return undefined;
  const { rows, columns } = TicTacToe.getCapabilities({ variant: id }).variant;
  return { rows, columns };
}
```

The descriptor also has `winLength`, `lineRule`, `drawRule`, `smallBoards` and
`markLimit`. This works for any implemented variant, unlike searching
`getVariants({ mode })`, which lists only the variants the mode can use.

## Gotchas

- Read difficulty lists from capabilities, not from `AI_DIFFICULTIES`:
  another engine or variant can offer different levels.
- Custom engines registered with `aiProviders` appear in capabilities and
  variant lists only when you pass the same `aiProviders` to the query.
- `getCapabilities()` and `getVariants()` throw `TypeError` for malformed query
  options or provider metadata, and `RangeError` for an unknown variant or mode.

## Next steps

- [Configure the AI](configure-the-ai.md): what each difficulty and parameter does.
- [Use the Rust engine](rust-engines.md): offer a WebAssembly engine next to the built-in ones.
- [AI providers](ai-providers.md): add engines that appear in these lists.

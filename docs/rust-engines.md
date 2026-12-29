# Use the Rust engine

`t3core/rust` is a second entry of the package with AI engines written in Rust
and compiled to WebAssembly. They are separate from the engines in `t3core`, so
an application that doesn't import this entry downloads no WebAssembly. The
entry is experimental: engines, variants and levels can still change in a
minor release.

| Engine | Same algorithm as | Variants | Options |
| --- | --- | --- | --- |
| `alphabeta-rust` | `alphabeta` | All | `difficulty`, `custom` and `seed`, as in [Configure the AI](configure-the-ai.md), with a [deeper custom search](#search-deeper) |

On every variant, `alphabeta-rust` plays the same moves as `alphabeta` from the
same difficulty and seed; it only finds them faster. The difference matters at
`hard` and `expert`. At `easy` and `normal` both answer in well under a
millisecond, and the first move of the Rust engine takes a few milliseconds
longer, because it compiles the module.

## Play against it

Register the engines with `aiProviders`, then select one by its ID:

```js
import { TicTacToe } from 't3core';
import { rustEngines } from 't3core/rust';

const game = new TicTacToe({
  mode: 'singleplayer',
  aiProviders: rustEngines,
  ai: { engine: 'alphabeta-rust', difficulty: 'expert' },
});
```

`rustEngines` lists every Rust engine; `rustAlphaBeta` is the single provider.
The WebAssembly module loads during the first AI calculation and is shared by
all games on the page. `dispose()` a game as usual; there is nothing else to
release.

Snapshots and summaries describe the player as `external`, with its level in
`configuration`:

```js
const { X } = game.getSnapshot().players;
console.log(X.provider, X.configuration.difficulty); // alphabeta-rust expert
```

See [AI players](summarize-a-game.md#ai-players) to show the level of any engine.

## Search deeper

The presets are the same as in `alphabeta`. The custom difficulty accepts a
higher `maxDepth` on the larger boards, where it makes the engine stronger than
`expert`, above all on `gomoku-15x15` and `ultimate-9x9`:

| Variant | Deepest `alphabeta` | Deepest `alphabeta-rust` | Search depth of `expert` |
| --- | --- | --- | --- |
| `classic-3x3` | 9 | 9 | 9 |
| `four-in-row-5x5` | 9 | 12 | 6 |
| `five-in-row-7x7` | 6 | 7 | 5 |
| `gomoku-15x15` | 4 | 6 | 4 |
| `ultimate-9x9` | 6 | 8 | 6 |
| `vanishing-3x3` | 17 | 17 | 17 |
| `vanishing-5x5` | 6 | 7 | 5 |
| `vanishing-7x7` | 4 | 5 | 4 |

```js
import { TicTacToe } from 't3core';
import { rustEngines } from 't3core/rust';

const game = new TicTacToe({
  mode: 'singleplayer',
  variant: 'gomoku-15x15',
  aiProviders: rustEngines,
  ai: { engine: 'alphabeta-rust', difficulty: 'custom', custom: { maxDepth: 6, mistakeRate: 0 } },
});
```

- Set `mistakeRate: 0` for the strongest play: the default of the custom
  difficulty is 0.15.
- Each level takes several times longer than the one before. At depth 6 on
  `gomoku-15x15`, nine moves in ten took under 0.1 s on a laptop, but the slowest
  took almost a second, and a phone is slower. Depth 5 stayed under 0.1 s. At depth 8 on
  `ultimate-9x9`, the first move of the game took about 0.3 s and later ones at most
  0.15 s. On `vanishing-5x5` and `vanishing-7x7` nine moves in ten took under
  25 ms at the deepest search. The slowest took about a quarter of a second on
  `vanishing-5x5`. On `vanishing-7x7` a few moves in ten thousand took over half
  a second and the slowest almost 4 s; depth 4 stayed under 0.1 s there.
- Read the range from `customParameters` in `getCapabilities()`. When a player
  switches to `alphabeta`, lower a saved `maxDepth` to that engine's `max`:
  a value outside the range throws `RangeError`.

## Let the player choose TypeScript or Rust

Pass the same `aiProviders` to `getCapabilities()`. Engines that share an
`algorithm` are versions of the same search, and `implementation` names their
language:

```js
import { TicTacToe } from 't3core';
import { rustEngines } from 't3core/rust';

const { aiEngines } = TicTacToe.getCapabilities({ variant: 'gomoku-15x15', aiProviders: rustEngines });
for (const { id, algorithm, implementation } of aiEngines) {
  console.log(id, algorithm, implementation);
}
// alphabeta alphabeta typescript
// mcts mcts typescript
// random random typescript
// alphabeta-rust alphabeta rust
```

A Rust engine added later may not support every variant. `getCapabilities()`
lists an engine only where it works, so build the choice from it.

`RUST_ENGINE_IDS` lists the IDs, and `isRustEngineId(value)` checks a saved or
typed one. `AI_ENGINE_IDS` and `isAIEngineId()` from `t3core` cover only the
built-in engines. Build the configuration separately for each guard, so
TypeScript accepts it without a cast:

```js
import { TicTacToe, isAIEngineId } from 't3core';
import { isRustEngineId, rustEngines } from 't3core/rust';

const { engine } = saved; // A player's choice from settings.
const game = new TicTacToe({
  mode: 'singleplayer',
  aiProviders: rustEngines,
  ai: isRustEngineId(engine) ? { engine } : { engine: isAIEngineId(engine) ? engine : 'alphabeta' },
});
```

## Content Security Policy

A page with a `script-src` policy must allow WebAssembly with
`'wasm-unsafe-eval'`. Otherwise the first AI move ends with the error code
`ai_initialization_failed`; `restart()` tries again. To keep the game playable,
create a new one with the built-in `alphabeta`.

## Gotchas

- Snapshots and summaries describe a Rust player as `external` with its ID in
  `provider`, and don't include its difficulty. Keep the selected options
  yourself if a result screen needs them.
- The search is synchronous, like the one of `alphabeta`: WebAssembly doesn't
  move it off the main thread. On `gomoku-15x15` at `expert`, a move can still
  block it for tens of milliseconds.

## Next steps

- [Build a setup screen](build-a-setup-screen.md): modes, variants and options from capabilities.
- [AI providers](ai-providers.md): write your own engine.

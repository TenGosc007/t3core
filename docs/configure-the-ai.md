# Configure the AI

AI players are configured with `ai` in `singleplayer` and with each
`aiPlayers` entry in `aivsai`. An empty configuration, or none at all, selects
alpha-beta at `normal` difficulty.

## Built-in engines

| Engine | Configuration | Difficulty |
| --- | --- | --- |
| `alphabeta` (default) | `{ engine?: 'alphabeta', difficulty?, custom?, seed? }` | Presets or `custom` |
| `random` | `{ engine: 'random', seed? }` | None: picks uniformly among legal moves |

To plug in your own engine, see [AI providers](ai-providers.md).

## Difficulty presets

Alpha-beta has four presets, easiest first:

| Difficulty | Search | Random moves | Plays like |
| --- | --- | --- | --- |
| `easy` | 1 ply | 30% | Takes a winning move, doesn't look ahead to block |
| `normal` (default) | 2 plies | 15% | Wins and blocks immediate threats |
| `hard` | 4 plies | 10% | Strong, still beatable |
| `expert` | full | none | Unbeatable on 3×3; varies among equally good moves |

```js
import { TicTacToe } from 't3core';

const game = new TicTacToe({ mode: 'singleplayer', ai: { difficulty: 'expert' } });
```

`AI_DIFFICULTIES` lists the presets in this order, and `isAIDifficulty(value)`
checks a saved or typed value before you pass it on. For a setup screen, read
the levels from capabilities instead; see
[Build a setup screen](build-a-setup-screen.md).

## Custom difficulty

`difficulty: 'custom'` sets the search yourself instead of choosing a preset:

```js
import { TicTacToe } from 't3core';

const game = new TicTacToe({
  mode: 'singleplayer',
  ai: { difficulty: 'custom', custom: { maxDepth: 3, mistakeRate: 0.05 } },
});
```

| Parameter | Range on `classic-3x3` | Default | Meaning |
| --- | --- | --- | --- |
| `maxDepth` | integer 1–9 | 2 | Plies searched; 9 is a full search |
| `mistakeRate` | 0–1 | 0.15 | Probability of a random move |

- Omitted parameters use the `normal` preset, so `custom: {}` plays like `normal`.
- `custom` is required with `difficulty: 'custom'` and rejected with any other
  difficulty. Values outside the range throw `RangeError`; unknown parameters
  and non-numeric values throw `TypeError`.
- `TicTacToe.getCapabilities().aiEngines` reports the ranges as
  `customParameters`, so a form can show them without hard-coding.
- `custom` is not part of `AI_DIFFICULTIES`, which stays ordered by strength.

## Seeds and reproducible games

Both built-in engines accept a finite numeric `seed`. A new game with the same
seeds, given the same human moves, plays the same AI moves, which is useful for
tests, replays and demos. Without a seed, an engine uses `Math.random`.

- Each AI player keeps its own random sequence. `restart()` continues that
  sequence instead of rewinding it; create a new game with the same seed to
  replay a game from the beginning.
- `hard` breaks ties between equally good moves deterministically, so its
  openings usually repeat. The other presets choose randomly among them.

## Next steps

- [Build a setup screen](build-a-setup-screen.md): let players choose the engine and difficulty.
- [AI providers](ai-providers.md): add an engine with its own options and difficulties.

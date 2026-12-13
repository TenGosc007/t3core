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

Alpha-beta has four presets, easiest first. On `classic-3x3`:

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

### On the larger boards

A full search is impossible on 25, 49 or 225 cells. On `four-in-row-5x5`,
`five-in-row-7x7` and `gomoku-15x15`, alpha-beta searches a limited number of
plies and scores the position by its open lines: runs of the win length that
hold only one player's symbols, each worth ten times more per symbol. It
considers only empty cells next to an occupied one, and opens in the center.

| Difficulty | Search on 5×5 | Search on 7×7 | Search on 15×15 | Random moves | Reads threats |
| --- | --- | --- | --- | --- | --- |
| `easy` | 1 ply | 1 ply | 1 ply | 30% | No |
| `normal` (default) | 2 plies | 2 plies | 2 plies | 15% | No |
| `hard` | 3 plies | 3 plies | 3 plies | 10% | Yes |
| `expert` | 6 plies | 5 plies | 4 plies | none | Yes |

- Reading threats means that a line one symbol short counts as a win for the
  player to move. Two such lines of the other player count as a loss when
  their empty cells differ, because one move cannot block both. So `hard` and `expert` block an open
  line before it becomes unstoppable: an open three on 7×7 and 15×15, an open
  two on 5×5. `hard` still plays some random moves.
- A random move is a cell next to the existing symbols, so a mistake still
  looks plausible.
- `expert` is the strongest level but, unlike on 3×3, not proven unbeatable.
- One calculation usually takes a few milliseconds. `expert` takes up to a few
  tens of milliseconds on 5×5 and 7×7, and up to about 0.2 s on 15×15.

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

| Parameter | `classic-3x3` | `four-in-row-5x5` | `five-in-row-7x7` | `gomoku-15x15` | Default | Meaning |
| --- | --- | --- | --- | --- | --- | --- |
| `maxDepth` | integer 1–9 | integer 1–9 | integer 1–6 | integer 1–4 | 2 | Plies searched; 9 is a full search on 3×3 |
| `mistakeRate` | 0–1 | 0–1 | 0–1 | 0–1 | 0.15 | Probability of a random move |

- Omitted parameters take the values of the `normal` preset. On `classic-3x3`,
  `custom: {}` therefore plays like `normal`. On the larger boards the other
  settings differ: custom search also reads threats, which `normal` does not,
  and breaks ties at random.
- On the larger boards a deep custom search takes longer than any preset:
  at the maximum depth a move usually takes a few tens of milliseconds, and the
  slowest up to about a quarter of a second. The calculation blocks the thread
  and cannot be interrupted, so `stop()` takes effect only after it ends.
- `custom` is required with `difficulty: 'custom'` and rejected with any other
  difficulty. Values outside the range throw `RangeError`; unknown parameters
  and non-numeric values throw `TypeError`.
- `TicTacToe.getCapabilities({ variant }).aiEngines` reports the ranges of a variant as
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

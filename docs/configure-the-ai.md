# Configure the AI

AI players are configured with `ai` in `singleplayer` and with each
`aiPlayers` entry in `aivsai`. An empty configuration, or none at all, selects
alpha-beta at `normal` difficulty.

## Built-in engines

| Engine | Configuration | Difficulty |
| --- | --- | --- |
| `alphabeta` (default) | `{ engine?: 'alphabeta', difficulty?, custom?, seed? }` | Presets or `custom` |
| `mcts` | `{ engine: 'mcts', difficulty?, custom?, seed? }` | Presets or `custom`; see [Monte Carlo tree search](#monte-carlo-tree-search) |
| `random` | `{ engine: 'random', seed? }` | None: picks uniformly among legal moves |

`AI_ENGINE_IDS` lists these IDs, and `isAIEngineId(value)` checks a saved or
typed one. An engine written in Rust is available from `t3core/rust`; see
[Use the Rust engine](rust-engines.md). To plug in your own engine, see
[AI providers](ai-providers.md).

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
  tens of milliseconds on 5×5 and 7×7, and up to about 0.1 s on 15×15.

### On ultimate-9x9

On [`ultimate-9x9`](game-modes.md#ultimate-tic-tac-toe) alpha-beta searches only
the small boards the rules allow, and scores the small boards won, the lines
each player can still complete with them, and a free choice of small board.

| Difficulty | Search | Random moves |
| --- | --- | --- |
| `easy` | 1 ply | 30% |
| `normal` (default) | 2 plies | 15% |
| `hard` | 4 plies | 10% |
| `expert` | 6 plies | none |

A random move is any legal one. Each level beats the one below it in most games.
A move at `expert` usually takes 10 to 20 ms, and the slowest up to about 0.1 s.

### Where symbols vanish

On the [vanishing variants](game-modes.md#vanishing-symbols) alpha-beta knows
which symbols vanish next, so it neither builds on them nor fears a line that is about to break up.

| Difficulty | Search on 3×3 / 5×5 / 7×7 | Reads threats | Random moves |
| --- | --- | --- | --- |
| `easy` | 1 / 1 / 1 ply | no | 30% |
| `normal` (default) | 2 / 2 / 2 plies | no | 15% |
| `hard` | 4 / 3 / 3 plies | yes | 10% |
| `expert` | 17 / 5 / 4 plies | yes | none |

- On `vanishing-3x3`, `expert` plays perfectly and finds every forced win. The
  first player has one, so it wins every game it opens; you can beat it only
  when you open.
- Each level beats the one below it in most games on every board.
- A move at `expert` usually takes a few milliseconds, and the slowest, on
  `vanishing-7x7`, up to about 0.1 s.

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

| Parameter | Range | Default | Meaning |
| --- | --- | --- | --- |
| `maxDepth` | integer from 1; the maximum depends on the variant | 2 | Plies searched |
| `mistakeRate` | 0–1 | 0.15 | Probability of a random move |

| Variant | Maximum `maxDepth` |
| --- | --- |
| `classic-3x3` | 9, a full search |
| `four-in-row-5x5` | 9 |
| `five-in-row-7x7` | 6 |
| `gomoku-15x15` | 4 |
| `ultimate-9x9` | 6 |
| `vanishing-3x3` | 17, which finds every forced win |
| `vanishing-5x5` | 6 |
| `vanishing-7x7` | 4 |

- Omitted parameters take the values of the `normal` preset. On `classic-3x3`
  and `ultimate-9x9`, `custom: {}` therefore plays like `normal`. On the
  n-in-a-row boards and where symbols vanish, custom search also reads threats,
  which `normal` does not. Custom search breaks ties at random.
- On the larger boards a deep custom search takes longer than any preset:
  at the maximum depth a move usually takes a few tens of milliseconds, and the
  slowest up to about a quarter of a second. The calculation blocks the thread
  and cannot be interrupted, so `stop()` takes effect only after it ends.
- The [Rust engine](rust-engines.md#search-deeper) accepts a higher `maxDepth`
  on the larger boards.
- `custom` is required with `difficulty: 'custom'` and rejected with any other
  difficulty. Values outside the range throw `RangeError`; unknown parameters
  and non-numeric values throw `TypeError`.
- `TicTacToe.getCapabilities({ variant }).aiEngines` reports the ranges of a variant as
  `customParameters`, so a form can show them without hard-coding.
- `custom` is not part of `AI_DIFFICULTIES`, which stays ordered by strength.

## Monte Carlo tree search

`engine: 'mcts'` chooses moves with Monte Carlo tree search instead of
alpha-beta. It plays out many simulated games from the current position and
picks the move that the search visited most. It plays every variant, uses the
same difficulty names and accepts a `seed`.

```js
import { TicTacToe } from 't3core';

const game = new TicTacToe({
  mode: 'singleplayer',
  variant: 'gomoku-15x15',
  ai: { engine: 'mcts', difficulty: 'hard' },
});
```

| Difficulty | Algorithm | Simulations on 3×3 / 5×5 / 7×7 / 15×15 / ultimate 9×9 |
| --- | --- | --- |
| `easy` | Plain MCTS: random playouts | 30 / 100 / 100 / 100 / 100 |
| `normal` (default) | Plain MCTS: random playouts | 150 / 400 / 400 / 800 / 400 |
| `hard` | Hybrid MCTS: smart playouts | 1,500 / 500 / 800 / 1,500 / 1,500 |
| `expert` | Hybrid MCTS: smart playouts | 6,000 / 6,000 / 6,000 / 5,000 / 6,000 |

The vanishing variants use the numbers of their board size, except on
`vanishing-7x7` with 1,000 for `normal` and 1,500 for `hard`.

- Plain MCTS finishes each simulated game with random moves, so with few
  simulations it can miss an immediate threat. Hybrid MCTS plays smarter
  simulations: it takes a win, blocks a loss and otherwise picks the most
  promising of a few cells near the symbols. Its search also plays a winning
  move, or the only block of an immediate loss, whenever there is one.
- The search considers only cells next to the symbols on the larger boards, as
  alpha-beta does. Simulations on 15×15 stop after 30 moves and are scored by
  the open lines. On `ultimate-9x9` the search considers every legal move, and
  simulations run to the end of the game. On the vanishing variants, which have
  no natural end, simulations stop after 10 moves.
- Each level beats the one below it in most games, but the two engines play
  differently at the same level name. On the boards where symbols stay, plain
  MCTS on `easy` and `normal` is stronger than alpha-beta on 3×3 and weaker on
  5×5 and 7×7; MCTS `expert` mostly draws with alpha-beta `expert` on those
  boards. No MCTS level is proven unbeatable, also not on 3×3.
- MCTS calculates in slices of about 12 ms and yields to the event loop between
  them. The page stays responsive and can show a thinking indicator, and
  `stop()`, `restart()`, undo and `dispose()` end the calculation at the next
  slice. One move takes up to about 0.1 s at `expert` on 15×15, and up to about
  half a second with the maximum custom `iterations` on 15×15. On `ultimate-9x9`
  the same takes up to about 0.2 s and 0.7 s.
- The budget is a number of simulations, not time, so a seed reproduces the
  moves on any device.

### Custom MCTS

```js
import { TicTacToe } from 't3core';

const game = new TicTacToe({
  mode: 'singleplayer',
  ai: { engine: 'mcts', difficulty: 'custom', custom: { iterations: 3000, exploration: 1 } },
});
```

| Parameter | Range | Default | Meaning |
| --- | --- | --- | --- |
| `iterations` | integer 10–20,000 | The variant's `normal` preset | Simulations per move |
| `exploration` | 0–4 | 1.4 | How often the search tries less visited moves |

Custom MCTS always uses hybrid playouts. The same rules as for alpha-beta apply:
omitted parameters take the `normal` values, values outside the range throw
`RangeError`, and `getCapabilities({ variant })` reports the ranges as
`customParameters`. The type of the options is `MCTSCustomOptions`.

## Seeds and reproducible games

All built-in engines accept a finite numeric `seed`. A new game with the same
seeds, given the same human moves, plays the same AI moves, which is useful for
tests, replays and demos. Without a seed, an engine uses `Math.random`.

- Each AI player keeps its own random sequence. `restart()` continues that
  sequence instead of rewinding it; create a new game with the same seed to
  replay a game from the beginning.
- Alpha-beta `hard` breaks ties between equally good moves deterministically,
  so its openings usually repeat. The other alpha-beta presets choose randomly
  among them.

## Next steps

- [Build a setup screen](build-a-setup-screen.md): let players choose the engine and difficulty.
- [AI providers](ai-providers.md): add an engine with its own options and difficulties.

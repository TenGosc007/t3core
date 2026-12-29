# Migrating to 4.0

t3core 4.0 adds Ultimate Tic Tac Toe, the `ultimate-9x9` variant, and three
variants where a player's oldest symbol vanishes: `vanishing-3x3`, `vanishing-5x5` and
`vanishing-7x7`. It also tells AI providers which moves produced a position,
because in these games they decide what the next one may do. Upgrading from 2.x?
Follow [Migrating to 3.0](v3-migration.md) first.

## Who is affected

| Change | Affects | Required step |
| --- | --- | --- |
| `AIInput` has new required fields, `lastMove` and `moves` | Code that builds an `AIInput` by hand, for example in a provider's tests | [Pass the last move](#pass-the-last-move) |
| `VariantId`, `VARIANT_IDS` and `getVariants()` include `ultimate-9x9` and the three vanishing variants | An exhaustive `switch` or `Record<VariantId, …>`, and a setup screen that lists every variant | [Handle the new variants](#handle-the-new-variants) |
| A variant descriptor has new required fields, `smallBoards` and `markLimit`, and `drawRule` can be `'repetition'` | Code that builds a `VariantDescriptor` by hand, for example in tests, or lists every draw rule | Add `smallBoards: null, markLimit: null`; handle `'repetition'` |
| `SessionSnapshot` has new required fields, `ultimate` and `vanishing` | Code that builds a snapshot by hand, for example in component tests | Add `ultimate: null, vanishing: null` |
| The `move` event has a new field, `removed` | Code that compares the whole payload, for example with an entry of `snapshot.moves` | Compare `player` and `position` |
| A provider with `supportedVariants: VARIANT_IDS` now also supports the new variants | Your own AI providers | List the variants the engine can play, or [pass the last move](#pass-the-last-move) |

The games on the existing boards, including the moves of the built-in engines
from the same seed, are unchanged.

## Handle the new variants

A `switch` or a `Record` over `VariantId` stops compiling until it covers
`ultimate-9x9`, `vanishing-3x3`, `vanishing-5x5` and `vanishing-7x7`. All of them
are playable with the code you have, because `legalMoves` already follows their
rules, but players need to see more than the board:

- On `ultimate-9x9`, the small board to play in. Draw it from
  `snapshot.ultimate` as in [Render a game](render-a-game.md#small-boards).
- On the vanishing variants, the symbol that vanishes next. Fade it out from
  `snapshot.vanishing` as in [Render a game](render-a-game.md#vanishing-symbols).

Or leave the variants out of your list until you do:

```js
import { TicTacToe } from 't3core';

const variants = TicTacToe.getVariants()
  .filter(({ smallBoards, markLimit }) => smallBoards === null && markLimit === null);
```

On the vanishing variants the board holds fewer symbols than the game has
moves, so count moves with `movesCount` or `moves.length`, never by counting
occupied cells.

## Pass the last move

`input.lastMove` is the `{ player, position }` move that produced
`input.board`, or `null` on an empty board. `rules.isLegalMove()` and
`rules.getLegalMoves()` accept it as a new optional last argument:

```ts
// 3.x:
// const moves = input.rules.getLegalMoves(input.board, input.aiSymbol);

// 4.0
const moves = input.rules.getLegalMoves(input.board, input.aiSymbol, input.lastMove);
```

- `classic-3x3`, `four-in-row-5x5`, `five-in-row-7x7` and `gomoku-15x15` ignore
  the argument, so a provider for these variants keeps working without it. On
  `ultimate-9x9` both methods throw `TypeError` when a position has symbols and
  the argument is missing.
- When a provider simulates moves, pass the move it simulated last. On the
  vanishing variants a simulated move also removes a symbol; see
  [AI providers](ai-providers.md#calculation-cancellation-and-ownership).
- `rules.getStatus()` accepts the list of moves as a new optional second
  argument. The vanishing variants need it to report a draw by repetition;
  without it they report only a win. Pass `input.moves` with the simulated moves
  added.
- Where you build an `AIInput` yourself, add `lastMove` and `moves`, the frozen
  list of every move so far. On an empty board they are `null` and `[]`.

## Next steps

- [Play in each mode](game-modes.md#ultimate-tic-tac-toe): the rules of Ultimate Tic Tac Toe and of [vanishing symbols](game-modes.md#vanishing-symbols).
- [AI providers](ai-providers.md): the input of a calculation and its rules.

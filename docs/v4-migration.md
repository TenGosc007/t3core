# Migrating to 4.0

t3core 4.0 tells AI providers which move produced a position, for rules in
which the last move decides where the next one may go. Upgrading from 2.x?
Follow [Migrating to 3.0](v3-migration.md) first.

## Who is affected

| Change | Affects | Required step |
| --- | --- | --- |
| `AIInput` has a new required field, `lastMove` | Code that builds an `AIInput` by hand, for example in a provider's tests | [Pass the last move](#pass-the-last-move) |

The games on the existing boards, including the moves of the built-in engines
from the same seed, are unchanged.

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
  the argument, so a provider for these variants keeps working without it.
- When a provider simulates moves, pass the move it simulated last.
- Where you build an `AIInput` yourself, add `lastMove`; it is `null` on an
  empty board.

## Next steps

- [AI providers](ai-providers.md): the input of a calculation and its rules.

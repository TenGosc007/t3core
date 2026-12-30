# Migrating to 5.0

t3core 5.0 can end a game before a line or the rules decide it: `forfeit()` records
a resignation, timeout or abandonment, and `agreeDraw()` a draw by agreement.
Results now say why a game ended. Upgrading from 3.x? Follow [Migrating to 4.0](v4-migration.md) first.

## Who is affected

| Change | Affects | Required step |
| --- | --- | --- |
| A win can have an empty `lines` | Code that reads the first line, or finds the winner from the lines | [Handle a win without a line](#handle-a-win-without-a-line) |
| A win and a draw in `gameStatus` have a new required field, `reason` | Code that builds or compares a whole result, for example in tests or in an AI provider | Add `reason: 'line'` to a win and `reason: 'position'` to a draw |
| `summarizeGame()` returns `schemaVersion: 2` with a new required field, `endReason`; `movesToWin` can be `null` for a win | Code that stores summaries, checks their version or ranks games by moves | [Read stored summaries](#read-stored-summaries) |

A game that never calls `forfeit()` or `agreeDraw()` ends as in 4.x: its wins have
`reason: 'line'` and at least one line, its draws `reason: 'position'`.

## Handle a win without a line

After a forfeit, `lines` is empty. `gameStatus.lines.flat()` keeps working and
highlights nothing; code that expects a line does not:

```js
// 4.x:
// const [line] = gameStatus.lines;
// drawStrike(line[0], line.at(-1));

// 5.0
for (const line of gameStatus.lines) drawStrike(line[0], line.at(-1));
if (gameStatus.reason !== 'line') showMessage(`${gameStatus.winner} wins by ${gameStatus.reason}`);
```

See [End a game early](control-a-game.md#end-a-game-early) to offer a resignation
or record a timeout.

## Read stored summaries

Summaries stored by 3.x and 4.x have `schemaVersion: 1` and no `endReason`. Those
games could only end by the rules, so convert them when you read them:

```js
function readSummary(stored) {
  if (stored.schemaVersion !== 1) return stored;
  return { ...stored, schemaVersion: 2, endReason: stored.result === 'win' ? 'line' : 'position' };
}
```

`movesToWin` is `null` after a forfeit, so a short game that the opponent gave
up does not enter a ranking of the fastest wins. `outcome` counts a forfeit as
a win or a loss like any other result.

## Next steps

- [Control a game](control-a-game.md#end-a-game-early): what a forfeit does in each phase.
- [Summarize a game](summarize-a-game.md): every field of the summary.

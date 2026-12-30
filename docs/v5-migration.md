# Migrating to 5.0

t3core 5.0 lets a player lose without a completed line: `forfeit()` ends a PvP
or singleplayer game by resignation, timeout or abandonment. Results now say
why a game was won. Upgrading from 3.x? Follow [Migrating to 4.0](v4-migration.md) first.

## Who is affected

| Change | Affects | Required step |
| --- | --- | --- |
| A win can have an empty `lines` | Code that reads the first line, or finds the winner from the lines | [Handle a win without a line](#handle-a-win-without-a-line) |
| The win in `gameStatus` has a new required field, `reason` | Code that builds or compares a whole win result, for example in tests or in an AI provider | Add `reason: 'line'` |
| `summarizeGame()` returns `schemaVersion: 2` with a new required field, `endReason`; `movesToWin` can be `null` for a win | Code that stores summaries, checks their version or ranks games by moves | [Read stored summaries](#read-stored-summaries) |

A game that never calls `forfeit()` still ends only with a line or a draw, so
its wins always have `reason: 'line'` and at least one line.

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
games could only be won by a line, so convert them when you read them:

```js
function readSummary(stored) {
  if (stored.schemaVersion !== 1) return stored;
  return { ...stored, schemaVersion: 2, endReason: stored.result === 'win' ? 'line' : null };
}
```

`movesToWin` is `null` after a forfeit, so a short game that the opponent gave
up does not enter a ranking of the fastest wins. `outcome` counts a forfeit as
a win or a loss like any other result.

## Next steps

- [Control a game](control-a-game.md#end-a-game-early): what a forfeit does in each phase.
- [Summarize a game](summarize-a-game.md): every field of the summary.

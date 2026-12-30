# Migrating to 5.0

t3core 5.0 can end a game before a line or the rules decide it: `forfeit()` records
a resignation, timeout or abandonment, and `agreeDraw()` a draw by agreement.
Results now say why a game ended. The new `remote` mode connects two players on
two devices, and a move refused on `ultimate-9x9` says why. Upgrading from 3.x? Follow [Migrating to 4.0](v4-migration.md) first.

## Who is affected

| Change | Affects | Required step |
| --- | --- | --- |
| A win can have an empty `lines` | Code that reads the first line, or finds the winner from the lines | [Handle a win without a line](#handle-a-win-without-a-line) |
| A win and a draw in `gameStatus` have a new required field, `reason` | Code that builds or compares a whole result, for example in tests or in an AI provider | Add `reason: 'line'` to a win and `reason: 'position'` to a draw |
| `summarizeGame()` returns `schemaVersion: 2` with a new required field, `endReason`; `movesToWin` can be `null` for a win | Code that stores summaries, checks their version or ranks games by moves | [Read stored summaries](#read-stored-summaries) |
| `SessionMode` has `remote`, `SESSION_PHASES` `remote-turn`, and `REJECTION_REASONS` `wrong_turn`, `duplicate_move`, `move_conflict`, `move_gap` and `invalid_move_number` | An exhaustive `switch` or `Record` over them, and a setup screen that lists every mode | [Handle the remote mode](#handle-the-remote-mode) |
| `playMove()` no longer returns the reason `illegal_move`; `REJECTION_REASONS` has `wrong_small_board` and `small_board_closed` instead | Code that checks for `illegal_move`, or an exhaustive `switch` or `Record` over the reasons | [Read the new refusal reasons](#read-the-new-refusal-reasons) |
| `SessionSnapshot` and the summary have a new required field, `localSymbol` | Code that builds them by hand, for example in component tests | Add `localSymbol: null` |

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

## Handle the remote mode

You meet the new phase and reasons at runtime only in games created with
`mode: 'remote'`; other games never report them. A `switch` or a `Record` over
modes, phases or reasons stops compiling until it covers the new names.

`getCapabilities().modes` lists `remote` for every variant. Leave it out of a
menu until your application can exchange moves:

```js
const modes = TicTacToe.getCapabilities().modes.filter((mode) => mode !== 'remote');
```

A game built from `TicTacToeOptions` can now be a `RemoteInstance`, which has no
`restart()`. Narrow it first, or type your options as `HumanOptions` or
`AivsAiOptions`, which did not change:

```ts
const game = new TicTacToe(options);
if (game.mode !== 'remote') await game.restart();
```

See [Play over a network](play-over-a-network.md) to use the mode.

## Read the new refusal reasons

Only `ultimate-9x9` reported `illegal_move`, for an empty cell in a small board
that was not open to the player. The new reasons tell the two cases apart:

| Reason | Meaning |
| --- | --- |
| `wrong_small_board` | The previous move sends the player to another small board, `snapshot.ultimate.activeBoard` |
| `small_board_closed` | The player may choose the small board, but this one is already won |

```js
const result = await game.playMove(cell);
if (result.status === 'rejected') {
  // 4.x: if (result.reason === 'illegal_move') showMessage('You cannot play there');
  if (result.reason === 'wrong_small_board') {
    showMessage(`Play in small board ${game.snapshot.ultimate.activeBoard + 1}`);
  }
  if (result.reason === 'small_board_closed') showMessage('This small board is already won');
}
```

`isRejectionReason('illegal_move')` is now `false`, so convert reasons that you
stored with 4.x. The AI error code `illegal_ai_move` did not change.

## Read stored summaries

Summaries stored by 3.x and 4.x have `schemaVersion: 1` and
neither `endReason` nor `localSymbol`. Those
games could only end by the rules, so convert them when you read them:

```js
function readSummary(stored) {
  if (stored.schemaVersion !== 1) return stored;
  const endReason = stored.result === 'win' ? 'line' : 'position';
  return { ...stored, schemaVersion: 2, endReason, localSymbol: null };
}
```

`movesToWin` is `null` after a forfeit, so a short game that the opponent gave
up does not enter a ranking of the fastest wins. `outcome` counts a forfeit as
a win or a loss like any other result.

## Next steps

- [Control a game](control-a-game.md#end-a-game-early): what a forfeit does in each phase.
- [Summarize a game](summarize-a-game.md): every field of the summary.

# Play over a network

In `remote` mode two people play from two devices. Each device has its own
game with the same variant and its own `localSymbol`. t3core checks turns,
legality and the order of moves; your application carries the messages, for
example over a WebSocket.

## Connect two sides

Send every local move with its number, and pass received moves to
`receiveMove()`. This example connects both sides in one process:

```js
import { TicTacToe } from 't3core';

function createSide(localSymbol, send) {
  const game = new TicTacToe({ mode: 'remote', localSymbol });
  game.on('move', ({ player, position }) => {
    // The event also reports the opponent's moves; send only your own.
    if (player === localSymbol) send({ position, moveNumber: game.movesCount });
  });
  return game;
}

const receive = (game) => async ({ position, moveNumber }) => {
  const result = await game.receiveMove(position, moveNumber);
  if (result.status === 'rejected') console.log(result.reason);
};

const o = createSide('O', (message) => receive(x)(message)); // Your network goes here.
const x = createSide('X', (message) => receive(o)(message));
await Promise.all([o.start(), x.start()]);

await o.playMove(4);
console.log(o.getSnapshot().phase); // 'remote-turn'
```

- `O` always opens, so the side with `localSymbol: 'X'` starts in `remote-turn`.
  Your application decides who plays which symbol.
- `canPlay` is true only in the local player's turn. `playMove()` in the
  opponent's turn is refused with `wrong_turn`.
- `moveNumber` counts from 1. In the `move` event it equals `movesCount`.
- Call `start()` before the first message arrives: `receiveMove()` is refused
  with `not_started` earlier.

## Handle received moves

Networks repeat, delay and reorder messages. `receiveMove()` applies a move only
when it is the next one, legal and the opponent's. It never throws for bad data,
and a refusal changes nothing:

| Reason | Meaning | What to do |
| --- | --- | --- |
| `duplicate_move` | This move is already in the game | Ignore it |
| `move_gap` | Moves before this one are missing | [Resynchronize](#reconnect-and-resynchronize) |
| `move_conflict` | A different move has this number | Resynchronize; the sides disagree |
| `wrong_turn` | The number is next, but the local player is to move | Reject the message |
| `invalid_move_number` | The number is not a positive integer | Reject the message |
| `invalid_index`, `already_selected`, `wrong_small_board`, `small_board_closed` | The rules do not allow the move | Reject the message |
| `game_finished` | The game has ended | Compare the results |

A server that broadcasts every move to both players needs no filter: your own
move comes back as `duplicate_move`.

## Reconnect and resynchronize

Take the moves from the side or server that you trust and create the game
again with [`initialMoves`](control-a-game.md#save-and-resume-a-game):

```js
function resume(old, moves) {
  const { localSymbol, variant } = old.getSnapshot();
  old.dispose();
  return new TicTacToe({ mode: 'remote', localSymbol, variant: variant.id, initialMoves: moves });
}
```

Register your listeners on the new game, then call `start()`. A game with
`timing: true` cannot be resumed this way.

## End a game

The moves do not carry a resignation, a timeout, a player who left or an agreed
draw. Send your own message for each, and record the same result on both sides:

```js
sendResignation();
game.forfeit(game.getSnapshot().localSymbol); // On your side.
opponentGame.forfeit(receivedSymbol, 'resignation'); // On the other side.
```

Offer a draw through your own messages and call `agreeDraw()` on both sides once
it is accepted. See [End a game early](control-a-game.md#end-a-game-early).

A resignation can cross a winning move on the way, so the two sides record
different results. A finished game refuses another result, so let a server or
one agreed side decide. The same holds for a timeout, because the two devices
measure time differently.

## What a remote game does not have

- **Undo and pause.** One side alone cannot take back a move or stop the game,
  so `undo()`, `undoTo()` and `stop()` are refused with `disabled`, and the options
  `undo: true` and `pause: true` throw.
- **`restart()`.** A late first move of the previous game would be legal in the
  new one. Create a new game for a rematch, dispose of the old one, and put an
  ID of the game in your messages so that late ones can be dropped.
- **Identity and trust.** t3core does not know who sent a message. Authenticate
  players in your application, and check results on a server when they matter.

## Next steps

- [Handle results and errors](handle-results-and-errors.md): every refusal reason.
- [Render a game](render-a-game.md): show whose turn it is.
- [Summarize a game](summarize-a-game.md): `outcome` is the local player's result.

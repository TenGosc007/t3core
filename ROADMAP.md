# Roadmap

Ideas for versions after 5.0. They are proposals without dates: names and
details can change, and an idea can be dropped.

## Compatible with 5.x

These add options, methods or optional fields, so they fit a minor release.

### Resume a game with its times

`initialMoves` cannot be combined with `timing: true`, because a list of moves
does not say how long they took. A timed remote game therefore cannot continue
after a lost connection. An option could load the saved times of the game and
of both players together with the moves.

This is the suggested first step, because it closes a gap in the remote mode.

### Time limits

`forfeit(player, 'timeout')` already records a loss on time, but the
application has to measure it. A time limit per player could end the game by
itself.

- The session clock has no timers today; a limit needs one that is cancelled
  by every move, by the end of the game and by `dispose()`.
- New snapshot fields must be optional to stay compatible.
- In a remote game the two devices measure time differently, so a server or
  one agreed side still has to decide.

### Suggest a move

`suggestMove()` could ask an AI engine for a move of the human player without
playing it, for example for a hint button. It must be cancelled when the
position changes, so a late answer never belongs to another position.

## Needs a major version

### Swap2 opening

Swap2 makes the opening of Gomoku fairer: one player places the first symbols
and the other chooses a side. It needs a new phase for that choice, and a
player's symbol would no longer be fixed for the whole game, which changes the
meaning of `humanSymbol`, `localSymbol` and `players`.

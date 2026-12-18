# Use t3core with React

The core has no UI dependency. Its bound `subscribe` and stable `getSnapshot`
form the external-store contract that React's `useSyncExternalStore` expects,
so no adapter package is needed. Keep two jobs apart: a component subscribes to
a game and pauses it, while an owner creates and disposes it. A dedicated
`t3core/react` entry with hooks and selectors is planned but not available yet.

## Subscribe a component to a game

```tsx
import { useEffect, useSyncExternalStore } from 'react';
import type { HumanInstance } from 't3core';

type Observable<Snapshot> = {
  subscribe(callback: () => void): () => void;
  getSnapshot(): Snapshot;
};

/** Renders from a game owned elsewhere; works for every mode and provider tuple. */
export function useGameSnapshot<Snapshot>(game: Observable<Snapshot>): Snapshot {
  return useSyncExternalStore(game.subscribe, game.getSnapshot, game.getSnapshot);
}

/** Starts a human-driven game while its board is visible, and pauses it when hidden. */
export function useRunWhileMounted(game: HumanInstance) {
  useEffect(() => {
    void game.start(); // Resumes after Strict Mode remounts or a hidden Activity is shown.
    return () => {
      game.stop(); // Pauses; never disposes, so the same game can resume.
    };
  }, [game]);
}
```

## Own the game outside render

Create a game in an event handler, a store or another owner whose lifetime
matches the game, and dispose it there when the game is removed for good:

```tsx
import { useState } from 'react';
import { TicTacToe, type SinglePlayerInstance } from 't3core';

export function GameScreen() {
  const [game, setGame] = useState<SinglePlayerInstance | null>(null);

  const newGame = () => {
    game?.dispose();
    setGame(new TicTacToe({ mode: 'singleplayer', ai: { difficulty: 'hard' } }));
  };
  const leave = () => {
    game?.dispose();
    setGame(null);
  };

  return game
    ? <Board game={game} onLeave={leave} onNewGame={newGame} />
    : <button onClick={newGame}>New game</button>;
}

function Board(props: { game: SinglePlayerInstance; onLeave: () => void; onNewGame: () => void }) {
  const { game } = props;
  const snapshot = useGameSnapshot(game);
  useRunWhileMounted(game);
  return (
    <div>
      {snapshot.board.map((field, index) => (
        <button key={index} disabled={!snapshot.canPlay} onClick={() => void game.playMove(index)}>
          {typeof field === 'number' ? '' : field}
        </button>
      ))}
      <button onClick={props.onNewGame}>New game</button>
      <button onClick={props.onLeave}>Leave</button>
    </div>
  );
}
```

Why the game is not created or disposed by the hook:

- **Strict Mode** calls `useState` initializers twice in development and keeps
  one result. A game created there runs provider factories for an instance
  that is then discarded and never disposed. Event handlers run once.
- **`<Activity mode="hidden">`** runs effect cleanups while keeping state. A
  cleanup that disposed the game would leave a hidden board unable to resume.
  Here the cleanup only calls `stop()`, and the next effect resumes with `start()`.
  A game created with `pause: false`, such as a timed game, refuses `stop()`
  with `disabled` and keeps running while hidden; its time keeps counting.
- **Custom providers** keep their types: the hooks accept any instance, so a
  game built with `aiProviders` needs no changes.

When `stop()` is refused, a pending AI request also keeps running and can
still play a move after the user leaves. Call `dispose()` before navigating
away: it aborts the request, so no further move is played.

If the owner itself can unmount, dispose the game from the code that removes
it, such as a navigation handler, or keep games in a store outside React. For
AI vs AI, call `step()` or `run()` from event handlers instead of
`useRunWhileMounted`.

These examples are not compiled by t3core's own checks, because React is not
a dependency of the package. Adapt them to your React version and lint rules.

## Server-side rendering

- Create game instances in the browser. Avoid module-level games shared by
  every request.
- Pass plain snapshot data across server/client boundaries, never instances.
- Supply a suitable initial snapshot as `getServerSnapshot` when the server
  renders a board.

## Other frameworks

Any framework with an external-store or observable primitive works the same
way: call `subscribe(callback)` when the view mounts, read `getSnapshot()` in
the callback, and call the returned function when it unmounts. The snapshot is
frozen and keeps its reference until the state changes, so reference equality
is enough to skip work.

## Next steps

- [Render a game](render-a-game.md): snapshot fields, phases and events.
- [Control a game](control-a-game.md): actions to call from event handlers.

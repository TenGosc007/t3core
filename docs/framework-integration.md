# Use t3core with React

The core has no UI dependency. Its bound `subscribe` and stable `getSnapshot`
form the external-store contract that React's `useSyncExternalStore` expects,
so no adapter package is needed. A dedicated `t3core/react` entry with hooks
and selectors is planned but not available yet.

## A hook for one board

```tsx
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { TicTacToe, type HumanOptions } from 't3core';

export function useTicTacToe(options: HumanOptions) {
  // One instance per mounted board; construction makes no moves.
  const [game] = useState(() => new TicTacToe(options));
  const disposeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const snapshot = useSyncExternalStore(game.subscribe, game.getSnapshot, game.getSnapshot);

  useEffect(() => {
    clearTimeout(disposeTimer.current); // A remount keeps the same game.
    void game.start();
    return () => {
      // Strict Mode remounts immediately: pause now and dispose on the next
      // tick, so a remount can cancel the disposal and resume the game.
      game.stop();
      disposeTimer.current = setTimeout(() => game.dispose(), 0);
    };
  }, [game]);

  return { game, snapshot };
}
```

This example is not compiled by t3core's own checks, because React is not a
dependency of the package. Adapt it to your React version and lint rules.

- The cleanup pauses with `stop()`, and `start()` in the next mount resumes the
  same game. The deferred `dispose()` runs only when no remount follows, that
  is, when the board is really removed. If a longer-lived owner keeps the
  instance, call `stop()` in the effect cleanup and `dispose()` from the owner.
- The configuration is read once. To change the mode or AI, mount a new board
  (for example with a different `key`).
- Read only `snapshot` while rendering; call actions from event handlers:
  `onClick={() => game.playMove(index)}`.
- For AI vs AI, type the options as `AivsAiOptions` and call `step()` or
  `run()` instead of `start()`.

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

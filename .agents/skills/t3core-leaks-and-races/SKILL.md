---
name: t3core-leaks-and-races
description: Review or test a t3core change for memory leaks, race conditions and render churn in applications. Use when a change adds an await, a timer, a listener, a cache, a message port or any other resource; when it touches session operations, cancellation, restart, undo or disposal; when a benchmark reports a leak; or when asked whether React or another UI will re-render more, keep more memory or see stale state.
---

# Leaks, races and render churn

Applications keep a game for a whole screen and render on every snapshot
publication, so three failures stay invisible in unit tests and expensive in
production: an object that outlives `dispose()`, an asynchronous continuation
that mutates a game it no longer owns, and a publication nobody needed.
This skill is the review checklist; [`t3core-perf`](../t3core-perf/SKILL.md)
measures and [`t3core-session-regression`](../t3core-session-regression/SKILL.md)
reproduces.

## 1. Memory

For every resource a change creates, name the line that releases it:

| Created | Released by | Check |
| --- | --- | --- |
| `subscribe()` callback, `on()` handler | The returned function, `off()`, `dispose()` | `SessionStore.clear()` and `removeAllListeners()` run in `dispose()`; later registrations are inert. |
| Timer (`setTimeout`), message port, `AbortController` listener | The operation's cancellation, the request's completion | `SessionOperation.delay()` clears its timer when cancelled; `finishRequest()` detaches a completed request; an MCTS yield closes its port. |
| AI strategy, Worker, WebAssembly instance | `AIStrategy.dispose()`, called once by the session | `disposeStrategies()` runs for every player even when one cleanup throws. |
| Module-level cache (`geometries`, the built-in catalog entries) | Never: it must be bounded | Keyed by variant or board shape only, never by game, callback or options object. |
| Board history, moves list | `restart()`, garbage collection after `dispose()` | A finished 15×15 game keeps about 240 kB of history until it is collected; a screen that keeps old games keeps that too. |

Then run `yarn bench:memory`. Its leak scenarios count objects still reachable
after garbage collection with a budget of zero; add a scenario in
[`benchmarks/suites/memory.mjs`](../../../benchmarks/suites/memory.mjs) for a
new resource type (a game disposed while the new work is pending, a callback
removed while it is in use). A heap scenario (`retainedBytes`) shows growth
per game; compare it with `--baseline <release>` before accepting it.

## 2. Races

A session is single-threaded but reentrant: every `await` and every callback
can run `restart()`, `stop()`, `undo()`, `dispose()` or a new action. The
contract is in [ARCHITECTURE.md](../../../ARCHITECTURE.md#lifecycle-concurrency-and-cancellation).
For every new asynchronous step or callback in `src/sessions/`:

1. After the `await` or the callback, check `_isCurrent(operation)` before
   reading or mutating `Game` and before publishing; return `aborted` otherwise.
2. Record side effects such as the clock after the generation check and
   before publication, so a stale answer records nothing.
3. Never hold state across an `await` that a newer operation also changes;
   read it again afterwards.
4. Validate human input before claiming an operation, so a refused action
   cannot supersede one that is still delivering events.
5. A new engine must stop or discard its work when its signal aborts, and
   must not resolve a newer request with an older answer.

Write the regression with a deferred provider promise, as
[`t3core-session-regression`](../t3core-session-regression/SKILL.md) describes:
start the old operation, invalidate it, resolve the old work, then assert the
result is `aborted`, the snapshot is unchanged and no event was emitted.
Existing suites: `src/tests/sessions/cancellation.test.ts`,
`providerCancellation.test.ts`, `reentrantRestart.test.ts`, `pacedRun.test.ts`.

## 3. Render churn

React's `useSyncExternalStore`, and every store that compares by reference,
re-renders once per notification and skips unchanged references. Keep these
contracts, which [`src/tests/facade/notificationBudget.test.ts`](../../../src/tests/facade/notificationBudget.test.ts)
and [`src/tests/sessions/snapshot.test.ts`](../../../src/tests/sessions/snapshot.test.ts) assert:

- One publication per state change; refusals, no-ops (`undoTo` of the
  current position, a repeated `start()`) and reads publish nothing.
  `SessionStore.publish()` already skips a publication whose phase, board and
  error did not change; a new phase or field must not defeat that check.
- A phase-only publication reuses `board`, `legalMoves`, `moves`,
  `undoTargets`, `ultimate`, `vanishing`, `gameStatus`, `variant`, `settings`,
  `players` and `timing`.
  A new snapshot field is either frozen once per session or replaced only
  when its value changes, never rebuilt per publication.
- `subscribe` and `getSnapshot` are bound once per instance; a new accessor
  follows the same pattern instead of returning a new function per read.
- An option such as `timing` must not add publications: a timed game
  publishes exactly what a default game publishes.

When a change needs a new publication, add the expected phases to the
notification budget test and say in the pull request which screens render
once more.

## 4. Report

State what was created and where it is released, which generation checks
guard the new continuation, and the notification counts before and after.
Run `yarn test:lib --run src/tests/facade/notificationBudget.test.ts src/tests/sessions`
and `yarn bench:memory`; for timing claims use `yarn bench:lib` as
[`t3core-perf`](../t3core-perf/SKILL.md) describes.

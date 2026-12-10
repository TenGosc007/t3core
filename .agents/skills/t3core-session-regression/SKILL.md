---
name: t3core-session-regression
description: Reproduce or test t3core session regressions involving restart, stop, undo, disposal, stale AI results, reentrant callbacks, snapshot identity, or event ordering.
---

# Test session contracts

Read the [lifecycle contract](../../../ARCHITECTURE.md#lifecycle-concurrency-and-cancellation)
and, when relevant, the [notification contract](../../../ARCHITECTURE.md#notifications-and-event-ordering).
The public reset-like action is `restart()`; `reset()` belongs to internal
Game/Board storage. Test through the facade unless the defect is internal.

Choose the affected mode and the closest existing suite:

- `src/tests/sessions/cancellation.test.ts` and `src/tests/sessions/providerCancellation.test.ts`
  for pending AI work, late results, abort signals, or provider cleanup.
- `src/tests/sessions/reentrantRestart.test.ts` for callbacks that supersede
  an operation or queue a new action while events are still being delivered.
- `src/tests/sessions/snapshot.test.ts` and `src/tests/facade/subscribe.test.ts`
  for snapshot identity, notification ordering, and subscription cleanup.
- `src/tests/sessions/undo.test.ts` and `src/tests/sessions/lifecycle.test.ts`
  for history changes, lifecycle actions, and mode-specific outcomes.
- `src/tests/sessions/callbackErrors.test.ts` for exceptions thrown by
  subscribers, event handlers or provider cleanup.
- `src/tests/facade/gameplay.test.ts` for event order in each mode and for
  refusals that must change nothing.
- `src/tests/sessions/pacedRun.test.ts` for paced AI-vs-AI runs.

Use a deferred move or provider promise, not sleeps, to control ordering.
Reuse `src/tests/sessions/lifecycle.helpers.ts` where it fits. Start the old
operation, invalidate it, then resolve or reject its pending work. Assert the
action outcome and that stale work neither overwrites the current snapshot
nor emits obsolete events. When testing reentrancy, trigger the newer action
inside the relevant callback and verify the newer operation keeps ownership.
For snapshot or cleanup changes, assert the affected contract directly:
reference equality on unchanged state, frozen arrays, or no calls to removed
listeners.

Follow [What to test and where](../../../CONTRIBUTING.md#what-to-test-and-where).
Run `yarn test:lib --run` with the affected test paths first. When fixing a bug,
confirm the regression fails before the fix when practical. Follow the repo
verification rules for code changes and report the scenario and check results.

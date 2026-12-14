---
name: t3core-leaks-and-races
description: Review or test a t3core change for memory leaks, race conditions and render churn in applications. Use when a change adds an await, a timer, a listener, a cache, a message port or any other resource; when it touches session operations, cancellation, restart, undo or disposal; when a benchmark reports a leak; or when asked whether React or another UI will re-render more, keep more memory or see stale state.
---

Read `${CLAUDE_PROJECT_DIR}/.agents/skills/t3core-leaks-and-races/SKILL.md`
and follow its checklist for the change or question in the request or
invocation arguments: `$ARGUMENTS`.

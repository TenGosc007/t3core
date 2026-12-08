---
name: t3core-architecture-review
description: Review t3core design patterns, module responsibilities, and dependency direction when evaluating a structural refactor or a new abstraction.
---

# Review the architecture

Read [ARCHITECTURE.md](../../../ARCHITECTURE.md) and trace the proposed change
from its normal entry point. Identify what varies and which module owns the
state or decision. Check actual import direction, including dependencies
introduced by internal barrels. Cite the import path that crosses a boundary
or closes a cycle.

- **Strategy** fits replaceable game rules or move selection. Keep rules in
  `game`/`strategies` and move selection in `ai`. A proposed strategy should
  identify concrete implementations and the contract they share.
- **Facade and Adapter** solve different problems in this library. Check that
  `TicTacToe` constructs the appropriate mode and exposes its public operations.
  Keep provider translation in `ProviderMoveStrategy` and turn orchestration
  and cancellation in sessions.
- **Observer** changes require checking the ordering of snapshots and events,
  cleanup for each subscription, and callbacks that restart or dispose the game.
- **Template Method** in `BaseSession` shares the start flow through `_resume`.
  Check which steps the base class can guarantee and which behavior genuinely
  varies by mode before adding hooks or subclasses.

Tie each recommendation to an existing dependency, a concrete variation, or a
contract at risk. Compare the proposed abstraction with a focused change to the
current design. Use the [public API review](../t3core-api-review/SKILL.md) for
consumer-facing changes and the [session regression workflow](../t3core-session-regression/SKILL.md)
when lifecycle or event behavior is at risk. Consult [Refactoring.Guru](https://refactoring.guru/design-patterns)
when a pattern's purpose or tradeoffs would clarify the decision.

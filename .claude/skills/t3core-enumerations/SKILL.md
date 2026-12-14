---
name: t3core-enumerations
description: Add, rename or use a member of a t3core enumeration (modes, phases, refusal reasons, error codes, symbols, variant IDs, difficulties, built-in engine IDs) and keep string literals out of runtime code. Use when a change adds a variant, engine, phase, reason or difficulty, when a review finds a bare string where a constant belongs, or when deciding between a TypeScript enum, a union type and a constant object.
---

Read `${CLAUDE_PROJECT_DIR}/.agents/skills/t3core-enumerations/SKILL.md` and
follow its workflow for the enumeration change or review in the request or
invocation arguments: `$ARGUMENTS`.

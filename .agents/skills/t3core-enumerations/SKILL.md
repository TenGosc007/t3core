---
name: t3core-enumerations
description: Add, rename or use a member of a t3core enumeration (modes, phases, refusal reasons, error codes, symbols, variant IDs, difficulties, built-in engine IDs) and keep string literals out of runtime code. Use when a change adds a variant, engine, phase, reason or difficulty, when a review finds a bare string where a constant belongs, or when deciding between a TypeScript enum, a union type and a constant object.
---

# Enumerations

t3core models every closed set of names in one way; a TypeScript `enum` is
never used, because it is not erasable, adds runtime objects to the bundle
and would force consumers to import a value where a string works.

| Part | Where | Purpose |
| --- | --- | --- |
| Union type, for example `VariantId` | The contract file of the owning module | Public type; consumers write the string literals. |
| Frozen list, for example `VARIANT_IDS` | The module's `constants.ts` | Public runtime list in a documented order, with a type guard such as `isVariantId()`. |
| Constant object, for example `VARIANT.CLASSIC_3X3` | Next to the list | Internal names for runtime code, so a member is renamed or added in one place. |
| Contract test | `src/tests/contracts/contracts.test.ts` and `src/tests/publicApi.test.ts` | Keeps the list, the object and the union equal. |

| Enumeration | Union type | List | Object | Guard |
| --- | --- | --- | --- | --- |
| Player symbols | `PlayerSymbol` | `PLAYER_SYMBOLS` | — (`otherSymbol()`) | `isPlayerSymbol` |
| Variants | `VariantId` | `VARIANT_IDS` | `VARIANT` | `isVariantId` |
| Forfeit reasons | `ForfeitReason` | `FORFEIT_REASONS` | — | `isForfeitReason` |
| Win reasons | `WinReason` | `WIN_REASONS`: `line`, then the forfeit reasons | — | `isWinReason` |
| Draw reasons | `DrawReason` | `DRAW_REASONS` | — | `isDrawReason` |
| Modes | `SessionMode` | `SESSION_MODES` | — | `isSessionMode` |
| Phases | `SessionPhase` | `SESSION_PHASES` | — | `isSessionPhase` |
| Refusal reasons | `RejectionReason` | `REJECTION_REASONS` | — | `isRejectionReason` |
| AI error codes | `EngineErrorCode` | `ENGINE_ERROR_CODES` | — | `isEngineErrorCode` |
| Difficulties | `AIDifficulty` | `AI_DIFFICULTIES` | `AIDifficulty`, `CUSTOM_DIFFICULTY` | `isAIDifficulty` |
| Built-in engines | `AIEngineId` | `AI_ENGINE_IDS`, in the order of `BUILTIN_PROVIDERS` | `BUILTIN_ENGINE`; `externalPlayer(provider, configuration)` describes engines from `aiProviders`, `EXTERNAL_PLAYER` the same without a provider ID and settings | `isAIEngineId` |
| Rust engines (`t3core/rust`) | `RustEngineId` | `RUST_ENGINE_IDS`, in the order of `rustEngines` | `RUST_ENGINE` (internal) | `isRustEngineId` |
| Game statuses | `GameStatus["status"]` | — | `PlayerMoveStatus`, `BackToMoveStatus` (internal results) | — |

## When a literal is fine and when it is not

- A literal in a **type position** (`readonly engine: "mcts"`, `Extract<..., { phase: "finished" }>`)
  is the union itself; keep it.
- A literal compared with or assigned to a value of the **union type**
  (`phase === "finished"`, `{ status: "rejected", reason: "busy" }`) is checked
  by the compiler: a typo does not compile. These literals stay; a constant
  object for modes, phases and reasons would add noise without safety.
- A literal compared with or stored in a **`string`-typed value** is unchecked:
  `provider.id === "alphabeta"`, `descriptor.id !== "classic-3x3"`, a
  `Record<string, ...>` key. Use the constant object. ESLint
  (`no-restricted-syntax` in `eslint.config.mts`) reports variant and engine
  ID literals in runtime code under `src/`, except in tests, which read like
  consumer code, and in the modules that define the constants.
- Documentation and tests use the literals, because that is what consumers write.

## Add a member

1. Add it to the union type and the frozen list, in the documented order
   (phases in lifecycle order, difficulties easiest first, variants and
   engines in catalog order). Add it to the constant object when one exists.
2. Run `yarn ts:check`: closed `Record<Member, ...>` tables such as
   `ALPHA_BETA_CONFIG`, `HEURISTIC_CONFIG` and `MCTS_CONFIG` fail until they
   cover the new member. Update them.
3. Run the contract tests; they compare the list, the object and the type.
4. A new built-in engine: register it in `BUILTIN_PROVIDERS` with a `describe`
   function and give `AIPlayerSummary` its variant; extend the lint
   selector for engine IDs in `eslint.config.mts`.
5. A new variant: extend the lint selector for variant IDs, the rule
   catalog, `HEURISTIC_CONFIG` and `HEURISTIC_MAX_DEPTH` (or a search of its
   own, as `ULTIMATE_CONFIG` and `VANISHING_CONFIG`) and the MCTS board settings; see [ARCHITECTURE.md](../../../ARCHITECTURE.md#public-api-and-internal-modules).
6. Every public member is a consumer-visible change: follow the
   [API change checklist](../../../CONTRIBUTING.md#public-api-and-compatibility)
   and document it with the [`t3core-docs`](../t3core-docs/SKILL.md) skill,
   including the migration guide, because an exhaustive `switch` in an
   application stops compiling.

## Review a change

Search the diff for new string literals in runtime code:
`git diff BASE...HEAD -- src ':!src/tests' | grep -n '"'`. For each literal,
ask whether a typo would compile. If the value is compared with a `string`,
used as a map key or passed where the parameter is `string`, replace it with
the constant; otherwise leave it. Run `yarn lint` for the automated part.

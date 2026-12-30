# Changelog

## [5.0.0](https://github.com/TenGosc007/t3core/compare/v4.2.0...v5.0.0) (2026-12-30)

### ⚠ BREAKING CHANGES

* **game:** a win and a draw in gameStatus have a new required field,
  reason, and the lines of a win are empty after a forfeit. summarizeGame()
  returns schemaVersion 2 with endReason, and movesToWin is null after a
  forfeit. See docs/v5-migration.md.
* **facade:** add a remote mode for play between two devices ([#106](https://github.com/TenGosc007/t3core/issues/106))
* **game:** RejectionReason and REJECTION_REASONS no longer have
  illegal_move; wrong_small_board and small_board_closed replace it. See
  docs/v5-migration.md.

### Features

* **facade:** add a remote mode for play between two devices ([#106](https://github.com/TenGosc007/t3core/issues/106)) ([4264fb8](https://github.com/TenGosc007/t3core/commit/4264fb87bbd3b05ec92eacf6b6bd4d821c04ac17))
* **facade:** start a game from a list of moves ([#105](https://github.com/TenGosc007/t3core/issues/105)) ([8e175ec](https://github.com/TenGosc007/t3core/commit/8e175ecfc5b08566566811b590ee5f66ad8eb064))
* **game:** end games by forfeit or agreement ([#103](https://github.com/TenGosc007/t3core/issues/103))
* **game:** tell why a small board refuses a move ([#107](https://github.com/TenGosc007/t3core/issues/107))

## [4.2.0](https://github.com/TenGosc007/t3core/compare/v4.1.0...v4.2.0) (2026-12-29)

### Features

* report the settings of external engines in snapshots ([#100](https://github.com/TenGosc007/t3core/issues/100)) ([2c8c762](https://github.com/TenGosc007/t3core/commit/2c8c762d50f00ca039f10ebb7b5484f22f105e5e))

## [4.1.0](https://github.com/TenGosc007/t3core/compare/v4.0.0...v4.1.0) (2026-12-29)

### Features

* replay whole positions and count small boards in summaries ([#98](https://github.com/TenGosc007/t3core/issues/98)) ([c1a4b0f](https://github.com/TenGosc007/t3core/commit/c1a4b0fab3a67cb27cb90095aa9258f4f620a55f))

## [4.0.0](https://github.com/TenGosc007/t3core/compare/v3.2.0...v4.0.0) (2026-12-29)

### ⚠ BREAKING CHANGES

* **game:** add Ultimate Tic Tac Toe on 9x9 ([#90](https://github.com/TenGosc007/t3core/issues/90))
* **ai:** AIInput has a new required field, moves.
* **ai:** pass the last move to AI providers and rules ([#89](https://github.com/TenGosc007/t3core/issues/89))
* **game:** VariantId and VARIANT_IDS have three new members,
  descriptors a required markLimit, snapshots a required vanishing, the
  move event a removed field, and drawRule can be repetition.

### Features

* **ai:** pass the last move to AI providers and rules ([#89](https://github.com/TenGosc007/t3core/issues/89)) ([0ae3940](https://github.com/TenGosc007/t3core/commit/0ae3940bbefa293a1c67aa52bff2fa33dc9dd240))
* **ai:** pass the whole move list to AI providers ([#92](https://github.com/TenGosc007/t3core/issues/92))
* **ai:** support the vanishing variants in the Rust engine ([#94](https://github.com/TenGosc007/t3core/issues/94)) ([126abd4](https://github.com/TenGosc007/t3core/commit/126abd49f18196c7d25f0f2e6b1151ac09387b7c))
* **ai:** support Ultimate Tic Tac Toe in the Rust engine ([#91](https://github.com/TenGosc007/t3core/issues/91)) ([d4911a3](https://github.com/TenGosc007/t3core/commit/d4911a36bc7cc8a263998106e3d195556de10253))
* **game:** add Ultimate Tic Tac Toe on 9x9 ([#90](https://github.com/TenGosc007/t3core/issues/90)) ([a5ed315](https://github.com/TenGosc007/t3core/commit/a5ed315396a2e055c05e284e00c182b21a7fa29e))
* **game:** add variants where the oldest symbol vanishes ([#93](https://github.com/TenGosc007/t3core/issues/93))

## [3.2.0](https://github.com/TenGosc007/t3core/compare/v3.1.0...v3.2.0) (2026-12-25)

### Features

* **ai:** add a Rust alpha-beta engine and exports for choosing an engine ([#83](https://github.com/TenGosc007/t3core/issues/83)) ([8d2dbf9](https://github.com/TenGosc007/t3core/commit/8d2dbf93886fba103aa9982c6a97ac68d4fac6ea))
* **ai:** allow deeper custom searches in Rust and speed up AI replies ([#86](https://github.com/TenGosc007/t3core/issues/86)) ([764635d](https://github.com/TenGosc007/t3core/commit/764635d430755f12681d8c225eec8ad31b7eadde))
* **ai:** support every board in the Rust alpha-beta engine ([#85](https://github.com/TenGosc007/t3core/issues/85)) ([4b06d02](https://github.com/TenGosc007/t3core/commit/4b06d02584445d656b248b6023f7e0dba22ea3b5))

### Performance Improvements

* **ai:** start the Rust engine without loading fetch and benchmark it against TypeScript ([#84](https://github.com/TenGosc007/t3core/issues/84)) ([612278b](https://github.com/TenGosc007/t3core/commit/612278b0cde0dd8bfd94108e1604e0338cc8d4c7))

## [3.1.0](https://github.com/TenGosc007/t3core/compare/v3.0.0...v3.1.0) (2026-12-20)

### Features

* **ai:** name the provider of external AI players in snapshots and summaries ([#79](https://github.com/TenGosc007/t3core/issues/79)) ([8edbb08](https://github.com/TenGosc007/t3core/commit/8edbb08db192a26b71c738bbe6edb0f1791be51f))
* **sessions:** expose the elapsed time of the current turn ([#78](https://github.com/TenGosc007/t3core/issues/78)) ([3345074](https://github.com/TenGosc007/t3core/commit/334507427eb79fbe9b3af47ce211fbfe0190e6f9))

## [3.0.0](https://github.com/TenGosc007/t3core/compare/v2.0.1...v3.0.0) (2026-12-14)

### ⚠ BREAKING CHANGES

* add 5x5 and 7x7 n-in-a-row variants with early draws ([#56](https://github.com/TenGosc007/t3core/issues/56))
* **ai:** add a Monte Carlo tree search engine ([#59](https://github.com/TenGosc007/t3core/issues/59))
* add game summaries with undo, pause and timing options ([#62](https://github.com/TenGosc007/t3core/issues/62))
* add the gomoku-15x15 variant ([#58](https://github.com/TenGosc007/t3core/issues/58))

### Features

* add 5x5 and 7x7 n-in-a-row variants with early draws ([#56](https://github.com/TenGosc007/t3core/issues/56)) ([fb0a5ee](https://github.com/TenGosc007/t3core/commit/fb0a5ee20cafd50ee6635b6308784048242cb9b1))
* add game summaries with undo, pause and timing options ([#62](https://github.com/TenGosc007/t3core/issues/62)) ([135c20a](https://github.com/TenGosc007/t3core/commit/135c20a48dbf7085c98e8dea476bd77e9a140bbf))
* add replayBoard for history previews and document continuous AI vs AI play ([#68](https://github.com/TenGosc007/t3core/issues/68)) ([2798d7a](https://github.com/TenGosc007/t3core/commit/2798d7a0c0c2ab35b69c0f069662b7ed9e822afe))
* add the gomoku-15x15 variant ([#58](https://github.com/TenGosc007/t3core/issues/58)) ([376e41b](https://github.com/TenGosc007/t3core/commit/376e41b0e657aace0ef1bff710d9eba744ce16bc))
* **ai:** add a Monte Carlo tree search engine ([#59](https://github.com/TenGosc007/t3core/issues/59)) ([6521ab1](https://github.com/TenGosc007/t3core/commit/6521ab161912754d38f3c9bcadf05e90318a9edb))

### Performance Improvements

* ship ES2020 bundles, speed up status checks and catalogs, and guard render churn ([#65](https://github.com/TenGosc007/t3core/issues/65)) ([42fcb23](https://github.com/TenGosc007/t3core/commit/42fcb23d7ae90d1a033f0628239228d0815f41df))

## [3.0.0-rc.1](https://github.com/TenGosc007/t3core/compare/v2.0.1...v3.0.0-rc.1) (2026-12-14)

### ⚠ BREAKING CHANGES

* add 5x5 and 7x7 n-in-a-row variants with early draws ([#56](https://github.com/TenGosc007/t3core/issues/56))
* **ai:** add a Monte Carlo tree search engine ([#59](https://github.com/TenGosc007/t3core/issues/59))
* add game summaries with undo, pause and timing options ([#62](https://github.com/TenGosc007/t3core/issues/62))
* add the gomoku-15x15 variant ([#58](https://github.com/TenGosc007/t3core/issues/58))

### Features

* add 5x5 and 7x7 n-in-a-row variants with early draws ([#56](https://github.com/TenGosc007/t3core/issues/56)) ([fb0a5ee](https://github.com/TenGosc007/t3core/commit/fb0a5ee20cafd50ee6635b6308784048242cb9b1))
* add game summaries with undo, pause and timing options ([#62](https://github.com/TenGosc007/t3core/issues/62)) ([135c20a](https://github.com/TenGosc007/t3core/commit/135c20a48dbf7085c98e8dea476bd77e9a140bbf))
* add the gomoku-15x15 variant ([#58](https://github.com/TenGosc007/t3core/issues/58)) ([376e41b](https://github.com/TenGosc007/t3core/commit/376e41b0e657aace0ef1bff710d9eba744ce16bc))
* **ai:** add a Monte Carlo tree search engine ([#59](https://github.com/TenGosc007/t3core/issues/59)) ([6521ab1](https://github.com/TenGosc007/t3core/commit/6521ab161912754d38f3c9bcadf05e90318a9edb))

### Performance Improvements

* ship ES2020 bundles, speed up status checks and catalogs, and guard render churn ([#65](https://github.com/TenGosc007/t3core/issues/65)) ([42fcb23](https://github.com/TenGosc007/t3core/commit/42fcb23d7ae90d1a033f0628239228d0815f41df))

## [2.0.1](https://github.com/TenGosc007/t3core/compare/v1.5.0...v2.0.1) (2026-12-11)

### ⚠ BREAKING CHANGES

* **sessions:** add paced AI-vs-AI autoplay and accept the current position in undoTo ([#50](https://github.com/TenGosc007/t3core/issues/50))
* **ai:** add setup discovery, engine option metadata and a custom difficulty ([#47](https://github.com/TenGosc007/t3core/issues/47))
* expose move history, undoTo, winning lines and runtime enumerations ([#44](https://github.com/TenGosc007/t3core/issues/44))
* harden error handling and focus the tests on the public facade ([#51](https://github.com/TenGosc007/t3core/issues/51))
* rebuild the public API around the TicTacToe facade ([#40](https://github.com/TenGosc007/t3core/issues/40))
* require Node.js 18 and prepare the 2.0.0 release ([#52](https://github.com/TenGosc007/t3core/issues/52))

### Features

* **ai:** add setup discovery, engine option metadata and a custom difficulty ([#47](https://github.com/TenGosc007/t3core/issues/47)) ([51344a2](https://github.com/TenGosc007/t3core/commit/51344a2323202443034e48d282e173433e848ab3))
* difficulty levels ([#46](https://github.com/TenGosc007/t3core/issues/46)) ([b235b78](https://github.com/TenGosc007/t3core/commit/b235b783cf56135b2350a94e137b04cb78f204ee))
* expose move history, undoTo, winning lines and runtime enumerations ([#44](https://github.com/TenGosc007/t3core/issues/44)) ([743d8cc](https://github.com/TenGosc007/t3core/commit/743d8cc74ae3cc67707b0d64842c923a1bf0efa2))
* harden error handling and focus the tests on the public facade ([#51](https://github.com/TenGosc007/t3core/issues/51)) ([1a09de6](https://github.com/TenGosc007/t3core/commit/1a09de68048dc5634be7334fb69de4c069f3f407))
* rebuild the public API around the TicTacToe facade ([#40](https://github.com/TenGosc007/t3core/issues/40)) ([7ab78dd](https://github.com/TenGosc007/t3core/commit/7ab78dd86c64983871311f262a9f0f8bf3e559ec))
* **sessions:** add paced AI-vs-AI autoplay and accept the current position in undoTo ([#50](https://github.com/TenGosc007/t3core/issues/50)) ([cc8c1cd](https://github.com/TenGosc007/t3core/commit/cc8c1cd445189c83532fa79b050f88f1bb61e450))

### Bug Fixes

* **package:** ship declarations once and index the docs in llms.txt ([#54](https://github.com/TenGosc007/t3core/issues/54)) ([60685fe](https://github.com/TenGosc007/t3core/commit/60685fede54bc7c8b23dce89e3f500b1f58615a1))

### Build System

* require Node.js 18 and prepare the 2.0.0 release ([#52](https://github.com/TenGosc007/t3core/issues/52)) ([44215ea](https://github.com/TenGosc007/t3core/commit/44215eabc3f1d07567ed9f88410714994f711caf))

## [2.0.0](https://github.com/TenGosc007/t3core/compare/v1.5.0...v2.0.0) (2026-12-10)

### ⚠ BREAKING CHANGES

* **sessions:** add paced AI-vs-AI autoplay and accept the current position in undoTo ([#50](https://github.com/TenGosc007/t3core/issues/50))
* **ai:** add setup discovery, engine option metadata and a custom difficulty ([#47](https://github.com/TenGosc007/t3core/issues/47))
* expose move history, undoTo, winning lines and runtime enumerations ([#44](https://github.com/TenGosc007/t3core/issues/44))
* harden error handling and focus the tests on the public facade ([#51](https://github.com/TenGosc007/t3core/issues/51))
* rebuild the public API around the TicTacToe facade ([#40](https://github.com/TenGosc007/t3core/issues/40))
* require Node.js 18 and prepare the 2.0.0 release ([#52](https://github.com/TenGosc007/t3core/issues/52))

### Features

* **ai:** add setup discovery, engine option metadata and a custom difficulty ([#47](https://github.com/TenGosc007/t3core/issues/47)) ([51344a2](https://github.com/TenGosc007/t3core/commit/51344a2323202443034e48d282e173433e848ab3))
* difficulty levels ([#46](https://github.com/TenGosc007/t3core/issues/46)) ([b235b78](https://github.com/TenGosc007/t3core/commit/b235b783cf56135b2350a94e137b04cb78f204ee))
* expose move history, undoTo, winning lines and runtime enumerations ([#44](https://github.com/TenGosc007/t3core/issues/44)) ([743d8cc](https://github.com/TenGosc007/t3core/commit/743d8cc74ae3cc67707b0d64842c923a1bf0efa2))
* harden error handling and focus the tests on the public facade ([#51](https://github.com/TenGosc007/t3core/issues/51)) ([1a09de6](https://github.com/TenGosc007/t3core/commit/1a09de68048dc5634be7334fb69de4c069f3f407))
* rebuild the public API around the TicTacToe facade ([#40](https://github.com/TenGosc007/t3core/issues/40)) ([7ab78dd](https://github.com/TenGosc007/t3core/commit/7ab78dd86c64983871311f262a9f0f8bf3e559ec))
* **sessions:** add paced AI-vs-AI autoplay and accept the current position in undoTo ([#50](https://github.com/TenGosc007/t3core/issues/50)) ([cc8c1cd](https://github.com/TenGosc007/t3core/commit/cc8c1cd445189c83532fa79b050f88f1bb61e450))

### Build System

* require Node.js 18 and prepare the 2.0.0 release ([#52](https://github.com/TenGosc007/t3core/issues/52)) ([44215ea](https://github.com/TenGosc007/t3core/commit/44215eabc3f1d07567ed9f88410714994f711caf))

## [2.0.0-canary.3](https://github.com/TenGosc007/t3core/compare/v1.5.0...v2.0.0-canary.3) (2026-12-09)

### ⚠ BREAKING CHANGES

* expose move history, undoTo, winning lines and runtime enumerations ([#44](https://github.com/TenGosc007/t3core/issues/44))
* rebuild the public API around the TicTacToe facade ([#40](https://github.com/TenGosc007/t3core/issues/40))

### Features

* **ai:** expose engine option metadata in capabilities ([5e25e9a](https://github.com/TenGosc007/t3core/commit/5e25e9ad458840208f37ac858dd22552cbd765fe))
* **ai:** support configurable custom difficulty for alpha-beta ([696396b](https://github.com/TenGosc007/t3core/commit/696396b3334b176b80f20aac48a989c7e62f2187))
* difficulty levels ([#46](https://github.com/TenGosc007/t3core/issues/46)) ([b235b78](https://github.com/TenGosc007/t3core/commit/b235b783cf56135b2350a94e137b04cb78f204ee))
* expose move history, undoTo, winning lines and runtime enumerations ([#44](https://github.com/TenGosc007/t3core/issues/44)) ([743d8cc](https://github.com/TenGosc007/t3core/commit/743d8cc74ae3cc67707b0d64842c923a1bf0efa2))
* **facade:** add mode-aware variant discovery API ([ee2d0b1](https://github.com/TenGosc007/t3core/commit/ee2d0b1618d60b0a716fe2f86ecae487239963d9))
* **facade:** default AI-vs-AI games to normal alpha-beta players ([1849f1c](https://github.com/TenGosc007/t3core/commit/1849f1cf407e51e6b1a557d3d1236ca97be97789))
* rebuild the public API around the TicTacToe facade ([#40](https://github.com/TenGosc007/t3core/issues/40)) ([7ab78dd](https://github.com/TenGosc007/t3core/commit/7ab78dd86c64983871311f262a9f0f8bf3e559ec))

## [2.0.0-canary.2](https://github.com/TenGosc007/t3core/compare/v1.5.0...v2.0.0-canary.2) (2026-12-08)

### ⚠ BREAKING CHANGES

* expose move history, undoTo, winning lines and runtime enumerations ([#44](https://github.com/TenGosc007/t3core/issues/44))
* rebuild the public API around the TicTacToe facade ([#40](https://github.com/TenGosc007/t3core/issues/40))

### Features

* expose move history, undoTo, winning lines and runtime enumerations ([#44](https://github.com/TenGosc007/t3core/issues/44)) ([743d8cc](https://github.com/TenGosc007/t3core/commit/743d8cc74ae3cc67707b0d64842c923a1bf0efa2))
* rebuild the public API around the TicTacToe facade ([#40](https://github.com/TenGosc007/t3core/issues/40)) ([7ab78dd](https://github.com/TenGosc007/t3core/commit/7ab78dd86c64983871311f262a9f0f8bf3e559ec))

## [2.0.0-canary.1](https://github.com/TenGosc007/t3core/compare/v1.5.0...v2.0.0-canary.1) (2026-12-01)

### ⚠ BREAKING CHANGES

* rebuild the public API around the TicTacToe facade ([#40](https://github.com/TenGosc007/t3core/issues/40))

### Features

* rebuild the public API around the TicTacToe facade ([#40](https://github.com/TenGosc007/t3core/issues/40)) ([7ab78dd](https://github.com/TenGosc007/t3core/commit/7ab78dd86c64983871311f262a9f0f8bf3e559ec))

New release notes are generated from Conventional Commits by `release-it`.

Earlier release notes are available in [.github/releases](.github/releases).

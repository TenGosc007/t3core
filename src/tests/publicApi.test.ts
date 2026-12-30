import type {
  AIConfig, AIDifficulty, AIEngineId, AIInput, BoardSnapshot, DrawReason, EngineError, EngineErrorCode, ForfeitReason, GameStatus,
  PlayerSymbol, RejectionReason, SessionMode, SessionPhase, VariantId, WinReason,
} from "@/index";

import { expect, expectTypeOf, test } from "vitest";

import * as core from "@/index";
import {
  AIProviderError, AI_DIFFICULTIES, AI_ENGINE_IDS, DRAW_REASONS, ENGINE_ERROR_CODES, FORFEIT_REASONS, PLAYER_SYMBOLS, REJECTION_REASONS,
  SESSION_MODES, SESSION_PHASES, TicTacToe, VARIANT_IDS, WIN_REASONS, isAIDifficulty, isAIEngineId, isDrawReason,
  isEngineErrorCode, isForfeitReason, isPlayerSymbol, isRejectionReason, isSessionMode, isSessionPhase, isVariantId, isWinReason,
} from "@/index";
import { resolveGameStrategy } from "@/strategies/strategies";

test("the public runtime API consists of the facade, provider error, game summary, board replay and enumerations", () => {
  expect(Object.keys(core).sort()).toEqual([
    "AIProviderError", "AI_DIFFICULTIES", "AI_ENGINE_IDS", "DRAW_REASONS", "ENGINE_ERROR_CODES", "FORFEIT_REASONS", "PLAYER_SYMBOLS", "REJECTION_REASONS",
    "SESSION_MODES", "SESSION_PHASES", "TicTacToe", "VARIANT_IDS", "WIN_REASONS", "isAIDifficulty", "isAIEngineId", "isDrawReason", "isEngineErrorCode",
    "isForfeitReason", "isPlayerSymbol", "isRejectionReason", "isSessionMode", "isSessionPhase", "isVariantId", "isWinReason", "replayBoard",
    "replayPosition", "summarizeGame",
  ]);
  expect(new AIProviderError("ai_timeout", "Budget exhausted").code).toBe("ai_timeout");
  expect(TicTacToe.getCapabilities().variant.id).toBe("classic-3x3");
});

test("public domain contracts share fixed symbols and immutable data", () => {
  expectTypeOf<PlayerSymbol>().toEqualTypeOf<"O" | "X">();
  expectTypeOf<AIInput["board"]>().toEqualTypeOf<BoardSnapshot>();
  expectTypeOf<AIInput["gameStatus"]>().toEqualTypeOf<GameStatus>();
  const game = new TicTacToe({ mode: "pvp" });
  expect("reset" in game).toBe(false);
  expectTypeOf(game.currentPlayer).toEqualTypeOf<PlayerSymbol>();
  expectTypeOf(game.board).toEqualTypeOf<BoardSnapshot>();
});

test("public facade supports all three modes", async () => {
  const pvp = new TicTacToe({ mode: "pvp" });
  await pvp.start();
  expect(await pvp.playMove(4)).toEqual({ status: "success", value: undefined });
  expect(pvp.movesCount).toBe(1);
  expect(pvp.snapshot.moves).toEqual([{ player: "O", position: 4 }]);
  expect(pvp.undoTo(0)).toEqual({ status: "success", value: undefined });
  expect(pvp.snapshot).toMatchObject({ movesCount: 0, moves: [], undoTargets: [] });

  const singleplayer = new TicTacToe({
    mode: "singleplayer",
    ai: { engine: "random", seed: 1 },
  });
  await singleplayer.start();
  expect(await singleplayer.playMove(4)).toEqual({ status: "success", value: undefined });
  expect(singleplayer.movesCount).toBe(2);

  const aivsai = new TicTacToe({
    mode: "aivsai",
    aiPlayers: [{ seed: 1 }, { seed: 2 }],
  });
  expect((await aivsai.run()).status).toBe("success");
  expect(["win", "draw"]).toContain(aivsai.gameStatus.status);
});

test("runtime enumerations list exactly the phase, refusal and AI error types, frozen", () => {
  expectTypeOf<(typeof SESSION_PHASES)[number]>().toEqualTypeOf<SessionPhase>();
  expectTypeOf<(typeof REJECTION_REASONS)[number]>().toEqualTypeOf<RejectionReason>();
  expectTypeOf<(typeof ENGINE_ERROR_CODES)[number]>().toEqualTypeOf<EngineErrorCode>();
  expectTypeOf<EngineError["code"]>().toEqualTypeOf<EngineErrorCode>();
  for (const list of [SESSION_PHASES, REJECTION_REASONS, ENGINE_ERROR_CODES]) {
    expect(Object.isFrozen(list)).toBe(true);
    expect(new Set(list).size).toBe(list.length);
  }
  expect(SESSION_PHASES).toContain(new TicTacToe({ mode: "pvp" }).snapshot.phase);
});

test("enumeration guards narrow untrusted values", () => {
  const value: unknown = "ai-thinking";
  if (isSessionPhase(value)) expectTypeOf(value).toEqualTypeOf<SessionPhase>();
  expect(isSessionPhase(value)).toBe(true);
  expect(isSessionPhase("thinking")).toBe(false);
  expect(isSessionPhase(1)).toBe(false);
  expect(isRejectionReason("invalid_undo_target")).toBe(true);
  expect(isRejectionReason("toString")).toBe(false);
  expect(isRejectionReason(null)).toBe(false);
  const code: unknown = "ai_timeout";
  if (isEngineErrorCode(code)) expectTypeOf(code).toEqualTypeOf<EngineErrorCode>();
  expect(isEngineErrorCode(code)).toBe(true);
  expect(isEngineErrorCode("timeout")).toBe(false);
  expect(isEngineErrorCode("toString")).toBe(false);
  expect(isEngineErrorCode(undefined)).toBe(false);
});

test("difficulty list matches AIConfig and the alpha-beta capabilities, easiest first", () => {
  type AlphaBetaDifficulty = NonNullable<Extract<AIConfig, { engine?: "alphabeta" }>["difficulty"]>;
  expectTypeOf<(typeof AI_DIFFICULTIES)[number]>().toEqualTypeOf<AIDifficulty>();
  // custom selects explicit search parameters; it is not part of the ordered preset list.
  expectTypeOf<AlphaBetaDifficulty>().toEqualTypeOf<AIDifficulty | "custom">();
  expect(AI_DIFFICULTIES).toEqual(["easy", "normal", "hard", "expert"]);
  expect(Object.isFrozen(AI_DIFFICULTIES)).toBe(true);
  const alphaBeta = TicTacToe.getCapabilities().aiEngines.find((engine) => engine.id === "alphabeta");
  expect(alphaBeta).toMatchObject({ difficulties: AI_DIFFICULTIES, defaultDifficulty: "normal" });
});

test("a guarded difficulty is accepted by the constructor without a cast", () => {
  const selected: unknown = "expert";
  if (!isAIDifficulty(selected)) throw new Error("Expected a difficulty");
  expectTypeOf(selected).toEqualTypeOf<AIDifficulty>();
  const game = new TicTacToe({ mode: "singleplayer", ai: { engine: "alphabeta", difficulty: selected } });
  expect(game.snapshot.phase).toBe("idle");
  game.dispose();
  for (const value of ["Hard", "random", "toString", "", null, 1]) expect(isAIDifficulty(value)).toBe(false);
});

test("the engine list matches AIConfig and the built-in capabilities of every variant", () => {
  expectTypeOf<(typeof AI_ENGINE_IDS)[number]>().toEqualTypeOf<AIEngineId>();
  expectTypeOf<AIEngineId>().toEqualTypeOf<NonNullable<AIConfig["engine"]>>();
  expect(AI_ENGINE_IDS).toEqual(["alphabeta", "mcts", "random"]);
  expect(Object.isFrozen(AI_ENGINE_IDS)).toBe(true);
  for (const variant of VARIANT_IDS) {
    const { aiEngines } = TicTacToe.getCapabilities({ variant });
    expect(aiEngines.map(({ id }) => id)).toEqual(AI_ENGINE_IDS);
  }
});

test("a guarded engine is accepted by the constructor without a cast", () => {
  const selected: unknown = "mcts";
  if (!isAIEngineId(selected)) throw new Error("Expected an engine");
  expectTypeOf(selected).toEqualTypeOf<AIEngineId>();
  const game = new TicTacToe({ mode: "singleplayer", ai: { engine: selected } });
  expect(game.snapshot.players.X).toMatchObject({ engine: "mcts", difficulty: "normal" });
  game.dispose();
  // Every engine except random also takes a preset chosen at runtime.
  const difficulty: AIDifficulty = "hard" as AIDifficulty;
  const ai: AIConfig = selected === "random" ? { engine: selected } : { engine: selected, difficulty };
  const tuned = new TicTacToe({ mode: "singleplayer", ai });
  expect(tuned.snapshot.players.X).toMatchObject({ engine: "mcts", difficulty: "hard" });
  tuned.dispose();
  for (const value of ["AlphaBeta", "external", "alphabeta-rust", "toString", "", null, 1]) {
    expect(isAIEngineId(value)).toBe(false);
  }
});

test("setup enumerations list exactly the symbol, variant and mode types, frozen", () => {
  expectTypeOf<(typeof PLAYER_SYMBOLS)[number]>().toEqualTypeOf<PlayerSymbol>();
  expectTypeOf<(typeof VARIANT_IDS)[number]>().toEqualTypeOf<VariantId>();
  expectTypeOf<(typeof SESSION_MODES)[number]>().toEqualTypeOf<SessionMode>();
  expect(PLAYER_SYMBOLS).toEqual(["O", "X"]);
  expect(new TicTacToe({ mode: "pvp" }).currentPlayer).toBe(PLAYER_SYMBOLS[0]);
  expect(SESSION_MODES).toEqual(["pvp", "singleplayer", "aivsai", "remote"]);
  for (const list of [PLAYER_SYMBOLS, VARIANT_IDS, SESSION_MODES]) {
    expect(Object.isFrozen(list)).toBe(true);
    expect(new Set(list).size).toBe(list.length);
  }
  for (const variant of VARIANT_IDS) {
    expect(resolveGameStrategy({ variant }).descriptor.id).toBe(variant);
    expect(TicTacToe.getCapabilities({ variant }).variant.id).toBe(variant);
  }
  expect(TicTacToe.getCapabilities().modes).toBe(SESSION_MODES);
});

test("result enumerations list exactly the win, forfeit and draw reasons, and their guards narrow", () => {
  expectTypeOf<(typeof FORFEIT_REASONS)[number]>().toEqualTypeOf<ForfeitReason>();
  expectTypeOf<(typeof WIN_REASONS)[number]>().toEqualTypeOf<WinReason>();
  expectTypeOf<Exclude<WinReason, ForfeitReason>>().toEqualTypeOf<"line">();
  expectTypeOf<(typeof DRAW_REASONS)[number]>().toEqualTypeOf<DrawReason>();
  expect(DRAW_REASONS).toEqual(["position", "agreement"]);
  expect(FORFEIT_REASONS).toEqual(["resignation", "timeout", "abandonment"]);
  expect(WIN_REASONS).toEqual(["line", ...FORFEIT_REASONS]);
  for (const list of [FORFEIT_REASONS, WIN_REASONS, DRAW_REASONS]) expect(Object.isFrozen(list)).toBe(true);
  expect(WIN_REASONS.every(isWinReason) && FORFEIT_REASONS.every(isForfeitReason) && DRAW_REASONS.every(isDrawReason)).toBe(true);
  for (const value of ["line", "Timeout", "toString", "", null, 1]) expect(isForfeitReason(value)).toBe(false);
  for (const value of ["line", "draw", "toString", "", null, 1]) expect(isDrawReason(value)).toBe(false);
  for (const value of ["draw", "toString", "", null, 1]) expect(isWinReason(value)).toBe(false);
});

test("setup guards narrow untrusted values so they reach the constructor without a cast", () => {
  const saved: Record<string, unknown> = { mode: "singleplayer", variant: "classic-3x3", symbol: "X" };
  const { mode, variant, symbol } = saved;
  if (!isSessionMode(mode) || !isVariantId(variant) || !isPlayerSymbol(symbol)) {
    throw new Error("Expected valid settings");
  }
  expectTypeOf(mode).toEqualTypeOf<SessionMode>();
  expectTypeOf(variant).toEqualTypeOf<VariantId>();
  expectTypeOf(symbol).toEqualTypeOf<PlayerSymbol>();
  const game = mode === "singleplayer"
    ? new TicTacToe({ mode, variant, humanSymbol: symbol })
    : new TicTacToe({ mode: "pvp", variant });
  expect(game.snapshot).toMatchObject({ mode: "singleplayer", humanSymbol: "X" });
  game.dispose();
  for (const value of ["o", "gomoku", "PvP", "toString", "", null, 3]) {
    expect(isPlayerSymbol(value) || isVariantId(value) || isSessionMode(value)).toBe(false);
  }
});

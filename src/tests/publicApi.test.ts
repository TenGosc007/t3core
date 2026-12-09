import type {
  AIConfig, AIDifficulty, AIInput, BoardSnapshot, GameStatus, PlayerSymbol, RejectionReason, SessionPhase,
} from "@/index";

import { expect, expectTypeOf, test } from "vitest";

import * as core from "@/index";
import {
  AIProviderError, AI_DIFFICULTIES, REJECTION_REASONS, SESSION_PHASES, TicTacToe,
  isAIDifficulty, isRejectionReason, isSessionPhase,
} from "@/index";

test("the public runtime API consists of the facade, provider error and enumerations", () => {
  expect(Object.keys(core).sort()).toEqual([
    "AIProviderError", "AI_DIFFICULTIES", "REJECTION_REASONS", "SESSION_PHASES", "TicTacToe",
    "isAIDifficulty", "isRejectionReason", "isSessionPhase",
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

test("runtime enumerations list exactly the phase and refusal types, frozen", () => {
  expectTypeOf<(typeof SESSION_PHASES)[number]>().toEqualTypeOf<SessionPhase>();
  expectTypeOf<(typeof REJECTION_REASONS)[number]>().toEqualTypeOf<RejectionReason>();
  expect(Object.isFrozen(SESSION_PHASES)).toBe(true);
  expect(Object.isFrozen(REJECTION_REASONS)).toBe(true);
  expect(new Set(SESSION_PHASES).size).toBe(SESSION_PHASES.length);
  expect(new Set(REJECTION_REASONS).size).toBe(REJECTION_REASONS.length);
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
});

test("difficulty list matches AIConfig and the alpha-beta capabilities, easiest first", () => {
  type AlphaBetaDifficulty = NonNullable<Extract<AIConfig, { engine?: "alphabeta" }>["difficulty"]>;
  expectTypeOf<(typeof AI_DIFFICULTIES)[number]>().toEqualTypeOf<AIDifficulty>();
  expectTypeOf<AlphaBetaDifficulty>().toEqualTypeOf<AIDifficulty>();
  expect(AI_DIFFICULTIES).toEqual(["easy", "normal", "hard", "perfect"]);
  expect(Object.isFrozen(AI_DIFFICULTIES)).toBe(true);
  const alphaBeta = TicTacToe.getCapabilities().aiEngines.find((engine) => engine.id === "alphabeta");
  expect(alphaBeta).toMatchObject({ difficulties: AI_DIFFICULTIES, defaultDifficulty: "normal" });
});

test("a guarded difficulty is accepted by the constructor without a cast", () => {
  const selected: unknown = "perfect";
  if (!isAIDifficulty(selected)) throw new Error("Expected a difficulty");
  expectTypeOf(selected).toEqualTypeOf<AIDifficulty>();
  const game = new TicTacToe({ mode: "singleplayer", ai: { engine: "alphabeta", difficulty: selected } });
  expect(game.snapshot.phase).toBe("idle");
  game.dispose();
  for (const value of ["Hard", "random", "toString", "", null, 1]) expect(isAIDifficulty(value)).toBe(false);
});

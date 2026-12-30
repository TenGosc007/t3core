import type { PlayerSymbol } from "@/game/contracts";

import { expect, test } from "vitest";

import { AI_DIFFICULTIES, AIDifficulty } from "@/ai/difficulty";
import { AlphaBetaStrategy } from "@/ai/engines/alphabeta/AlphaBetaStrategy";
import { ALPHA_BETA_CONFIG } from "@/ai/engines/alphabeta/config";
import { Game } from "@/game/Game";

/**
 * Plays every possible opponent reply against `expert`, through the strategy
 * the facade's alpha-beta provider uses, and returns the number of finished
 * games. Fails on the first game the AI loses.
 */
async function exploreAgainstEveryReply(aiSymbol: PlayerSymbol): Promise<number> {
  const game = new Game();
  const opponentSymbol: PlayerSymbol = aiSymbol === "O" ? "X" : "O";
  let seed = 0;
  let finished = 0;

  const play = async (index: number): Promise<void> => {
    // Game.movesCount keeps moves after a restored position; moves stops at it.
    const plies = game.moves.length;
    expect(game.savePlayerMove(index)).toBe("success");
    await explore();
    expect(game.backToMove(plies)).toBe("success");
  };

  const explore = async (): Promise<void> => {
    const status = game.gameStatus;
    if (status.status !== "running") {
      expect(status.status === "win" ? status.winner : aiSymbol).toBe(aiSymbol);
      finished++;
      return;
    }
    if (game.currentPlayer === aiSymbol) {
      // A new seed per position exercises the random choice among optimal moves.
      const strategy = new AlphaBetaStrategy({ difficulty: AIDifficulty.EXPERT, seed: seed++ });
      await play(await strategy.calculateMove(game.board, { aiSymbol, opponentSymbol, gameStatus: status }));
      return;
    }
    for (let index = 0; index < 9; index++) {
      if (typeof game.board[index] !== "string") await play(index);
    }
  };

  await explore();
  return finished;
}

test("expert never loses as O against any sequence of replies", async () => {
  expect(await exploreAgainstEveryReply("O")).toBeGreaterThan(0);
});

test("expert never loses as X against any sequence of replies", async () => {
  expect(await exploreAgainstEveryReply("X")).toBeGreaterThan(0);
});

test("expert against expert always draws, whatever the seeds", async () => {
  for (let seed = 0; seed < 10; seed++) {
    const game = new Game();
    const players = {
      O: new AlphaBetaStrategy({ difficulty: AIDifficulty.EXPERT, seed }),
      X: new AlphaBetaStrategy({ difficulty: AIDifficulty.EXPERT, seed: seed + 100 }),
    };
    while (game.gameStatus.status === "running") {
      const aiSymbol = game.currentPlayer;
      const opponentSymbol: PlayerSymbol = aiSymbol === "O" ? "X" : "O";
      const move = await players[aiSymbol].calculateMove(game.board, {
        aiSymbol, opponentSymbol, gameStatus: game.gameStatus,
      });
      game.savePlayerMove(move);
    }
    expect(game.gameStatus).toEqual({ status: "draw", reason: "position" });
  }
});

test("levels get stronger in list order: deeper search and fewer random moves", () => {
  for (let level = 1; level < AI_DIFFICULTIES.length; level++) {
    const weaker = ALPHA_BETA_CONFIG[AI_DIFFICULTIES[level - 1] ?? "easy"];
    const stronger = ALPHA_BETA_CONFIG[AI_DIFFICULTIES[level] ?? "expert"];
    expect(stronger.maxDepth).toBeGreaterThan(weaker.maxDepth);
    expect(stronger.mistakeRate).toBeLessThan(weaker.mistakeRate);
  }
  expect(ALPHA_BETA_CONFIG.expert).toMatchObject({ maxDepth: 9, mistakeRate: 0 });
});

test("normal blocks an immediate threat unless it rolls a random move; easy does not search for it", async () => {
  // O has 0 and 1 and threatens 2; X is to move.
  const game = new Game();
  game.savePlayerMove(0);
  game.savePlayerMove(4);
  game.savePlayerMove(1);
  const context = { aiSymbol: "X" as const, opponentSymbol: "O" as const, gameStatus: game.gameStatus };
  // A fresh strategy per seed makes each answer independent of earlier calls.
  const blocks = async (difficulty: AIDifficulty) => {
    let blocked = 0;
    for (let seed = 0; seed < 100; seed++) {
      const strategy = new AlphaBetaStrategy({ difficulty, seed });
      if (await strategy.calculateMove(game.board, context) === 2) blocked++;
    }
    return blocked;
  };
  // Normal plays ~15% random moves, which may still land on 2.
  expect(await blocks(AIDifficulty.NORMAL)).toBeGreaterThan(75);
  // Easy sees only its own move, so 2 is one of several equal choices.
  expect(await blocks(AIDifficulty.EASY)).toBeLessThan(50);
  expect(await blocks(AIDifficulty.EXPERT)).toBe(100);
});

test("custom with the normal values replays the normal move sequence for a seed", async () => {
  const { maxDepth, mistakeRate } = ALPHA_BETA_CONFIG.normal;
  for (let seed = 0; seed < 20; seed++) {
    const normal = new AlphaBetaStrategy({ difficulty: AIDifficulty.NORMAL, seed });
    const custom = new AlphaBetaStrategy({ difficulty: "custom", custom: { maxDepth, mistakeRate }, seed });
    const game = new Game();
    while (game.gameStatus.status === "running") {
      const aiSymbol = game.currentPlayer;
      const context = { aiSymbol, opponentSymbol: aiSymbol === "O" ? "X" as const : "O" as const, gameStatus: game.gameStatus };
      const move = await normal.calculateMove(game.board, context);
      expect(await custom.calculateMove(game.board, context)).toBe(move);
      game.savePlayerMove(move);
    }
  }
});

test("custom with a full search and no random moves blocks every immediate threat", async () => {
  const game = new Game();
  game.savePlayerMove(0);
  game.savePlayerMove(4);
  game.savePlayerMove(1);
  for (let seed = 0; seed < 50; seed++) {
    const strategy = new AlphaBetaStrategy({ difficulty: "custom", custom: { maxDepth: 9, mistakeRate: 0 }, seed });
    const context = { aiSymbol: "X" as const, opponentSymbol: "O" as const, gameStatus: game.gameStatus };
    expect(await strategy.calculateMove(game.board, context)).toBe(2);
  }
});

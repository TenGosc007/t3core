import type { PlayerSymbol } from "@/game/contracts";

import { expect, test } from "vitest";

import { AlphaBetaStrategy, getBestMove } from "@/ai";
import { AI_DIFFICULTIES, AIDifficulty } from "@/ai/difficulty";
import { ALPHA_BETA_CONFIG } from "@/ai/engines/alphabeta/config";
import { Game } from "@/game/Game";

/**
 * Plays every possible opponent reply against `perfect`, through the strategy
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
      const strategy = new AlphaBetaStrategy({ difficulty: AIDifficulty.PERFECT, seed: seed++ });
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

test("perfect never loses as O against any sequence of replies", async () => {
  expect(await exploreAgainstEveryReply("O")).toBeGreaterThan(0);
});

test("perfect never loses as X against any sequence of replies", async () => {
  expect(await exploreAgainstEveryReply("X")).toBeGreaterThan(0);
});

test("perfect against perfect always draws, whatever the seeds", async () => {
  for (let seed = 0; seed < 10; seed++) {
    const game = new Game();
    const players = {
      O: new AlphaBetaStrategy({ difficulty: AIDifficulty.PERFECT, seed }),
      X: new AlphaBetaStrategy({ difficulty: AIDifficulty.PERFECT, seed: seed + 100 }),
    };
    while (game.gameStatus.status === "running") {
      const aiSymbol = game.currentPlayer;
      const opponentSymbol: PlayerSymbol = aiSymbol === "O" ? "X" : "O";
      const move = await players[aiSymbol].calculateMove(game.board, {
        aiSymbol, opponentSymbol, gameStatus: game.gameStatus,
      });
      game.savePlayerMove(move);
    }
    expect(game.gameStatus).toEqual({ status: "draw" });
  }
});

test("levels get stronger in list order: deeper search and fewer random moves", () => {
  for (let level = 1; level < AI_DIFFICULTIES.length; level++) {
    const weaker = ALPHA_BETA_CONFIG[AI_DIFFICULTIES[level - 1] ?? "easy"];
    const stronger = ALPHA_BETA_CONFIG[AI_DIFFICULTIES[level] ?? "perfect"];
    expect(stronger.maxDepth).toBeGreaterThan(weaker.maxDepth);
    expect(stronger.mistakeRate).toBeLessThan(weaker.mistakeRate);
  }
  expect(ALPHA_BETA_CONFIG.perfect).toMatchObject({ maxDepth: 9, mistakeRate: 0 });
});

test("normal blocks an immediate threat unless it rolls a random move; easy does not search for it", () => {
  // O has 0 and 1 and threatens 2; X is to move.
  const game = new Game();
  game.savePlayerMove(0);
  game.savePlayerMove(4);
  game.savePlayerMove(1);
  const blocks = (difficulty: AIDifficulty) => {
    let blocked = 0;
    for (let seed = 0; seed < 100; seed++) {
      const result = getBestMove(game, { difficulty, symbol: "X", opponentSymbol: "O", seed });
      if (result.status === "success" && result.index === 2) blocked++;
    }
    return blocked;
  };
  // Normal plays ~15% random moves, which may still land on 2.
  expect(blocks(AIDifficulty.NORMAL)).toBeGreaterThan(75);
  // Easy sees only its own move, so 2 is one of several equal choices.
  expect(blocks(AIDifficulty.EASY)).toBeLessThan(50);
  expect(blocks(AIDifficulty.PERFECT)).toBe(100);
});

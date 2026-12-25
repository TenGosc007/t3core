import type { AIDifficulty } from "@/ai/difficulty";
import type { BoardField, PlayerSymbol } from "@/game/contracts";
import type { AIConfig } from "@/index";

import { expect, test } from "vitest";

import { AI_DIFFICULTIES } from "@/ai/difficulty";
import { AlphaBetaStrategy } from "@/ai/engines/alphabeta/AlphaBetaStrategy";
import { HEURISTIC_CONFIG } from "@/ai/engines/alphabeta/config";
import { chooseHeuristicMove } from "@/ai/engines/alphabeta/heuristicSearch";
import { AI, getLineGeometry, LinePosition, OPPONENT, type Side } from "@/ai/engines/linePosition";
import { mulberry32, pickRandom } from "@/ai/rng";
import { MoveStrategyError } from "@/ai/types";
import { TicTacToe } from "@/index";
import { fiveInRow7x7Strategy, fourInRow5x5Strategy } from "@/strategies/variants/nInRow";

const variant7x7 = fiveInRow7x7Strategy.descriptor;

/** Builds a 7x7 board from rows of `O`, `X` and `.` for an empty cell. */
function board7x7(...rows: string[]): readonly BoardField[] {
  return Object.freeze([...rows.join("")].map((cell, index) => cell === "." ? index + 1 : cell === "O" ? "O" : "X"));
}

function move(difficulty: AIDifficulty, board: readonly BoardField[], aiSymbol: PlayerSymbol, seed = 1) {
  return new AlphaBetaStrategy({ difficulty, seed }).calculateMove(board, {
    aiSymbol, opponentSymbol: aiSymbol === "O" ? "X" : "O", gameStatus: { status: "running" }, variant: variant7x7,
  });
}

// O to move: O has four in row 3 and wins at 22 or 27; X needs 22 to complete column 1.
const race = board7x7(
  ".X.....",
  ".X.....",
  ".X.....",
  "..OOOO.",
  ".X.....",
  ".......",
  ".......",
);

test("every level completes its own line when it is one move short", async () => {
  // A mistake can skip the win, so the levels with mistakes are checked across seeds.
  for (const difficulty of AI_DIFFICULTIES) {
    let wins = 0;
    for (let seed = 0; seed < 20; seed++) {
      if ([22, 27].includes(await move(difficulty, race, "O", seed))) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(difficulty === "expert" ? 20 : 10);
  }
});

test("levels that look past their own move block the opponent's winning cell", async () => {
  // O to move without a win of its own; X completes column 1 at 22.
  const threat = board7x7(
    ".X.....",
    ".X.....",
    ".X.....",
    "..O.O..",
    ".X.....",
    ".......",
    "O....O.",
  );
  for (const difficulty of ["normal", "hard", "expert"] as const) {
    let blocks = 0;
    for (let seed = 0; seed < 20; seed++) {
      if (await move(difficulty, threat, "O", seed) === 22) blocks++;
    }
    expect(blocks).toBeGreaterThanOrEqual(difficulty === "expert" ? 20 : 10);
  }
});

test("expert stops an open three before it becomes an unstoppable open four", async () => {
  // X to move. After X at 21 or 27, O extends to an open four; only 22 and 26 hold.
  const openThree = board7x7(
    ".......",
    ".......",
    ".......",
    "..OOO..",
    "...X...",
    "....X..",
    ".......",
  );
  for (let seed = 0; seed < 5; seed++) {
    expect([22, 26]).toContain(await move("expert", openThree, "X", seed));
  }
});

test("the search scores positions drawn by the early-draw rule as draws", async () => {
  // X to move with four empty cells; every move is an exact draw, so a search
  // that scores rule draws as 0 ties them all and picks among them at random.
  const board = Object.freeze([
    "O", "O", "O", "X", 5,
    "O", "X", "O", "O", "X",
    "X", "X", 13, "O", 15,
    "X", "O", "X", "O", "X",
    21, "X", "O", "X", "O",
  ] satisfies BoardField[]);
  const picks = new Set<number>();
  for (let seed = 0; seed < 20; seed++) {
    const strategy = new AlphaBetaStrategy({ difficulty: "custom", custom: { maxDepth: 2, mistakeRate: 0 }, seed });
    picks.add(await strategy.calculateMove(board, {
      aiSymbol: "X", opponentSymbol: "O", gameStatus: { status: "running" }, variant: fourInRow5x5Strategy.descriptor,
    }));
  }
  expect(picks.size).toBeGreaterThan(1);
  for (const pick of picks) expect([4, 12, 14, 20]).toContain(pick);
});

test("a mistake is still a move next to the existing symbols", async () => {
  const strategy = new AlphaBetaStrategy({ difficulty: "custom", custom: { maxDepth: 1, mistakeRate: 1 }, seed: 3 });
  const board = board7x7(".......", ".......", ".......", "...O...", ".......", ".......", ".......");
  for (let turn = 0; turn < 20; turn++) {
    const index = await strategy.calculateMove(board, {
      aiSymbol: "X", opponentSymbol: "O", gameStatus: { status: "running" }, variant: variant7x7,
    });
    expect(Math.abs(Math.floor(index / 7) - 3)).toBeLessThanOrEqual(1);
    expect(Math.abs((index % 7) - 3)).toBeLessThanOrEqual(1);
    expect(index).not.toBe(24);
  }
});

test("the opening takes the center, and a full board or a mismatched board is refused", async () => {
  const empty = Object.freeze(Array.from({ length: 49 }, (_, index) => index + 1));
  expect(await move("expert", empty, "O")).toBe(24);
  const full = Object.freeze(Array.from({ length: 49 }, (_, index) => (index % 3 === 0 ? "O" : "X")));
  await expect(move("hard", full, "O")).rejects.toBeInstanceOf(MoveStrategyError);
  const strategy = new AlphaBetaStrategy();
  await expect(strategy.calculateMove(empty.slice(0, 9), {
    aiSymbol: "O", opponentSymbol: "X", gameStatus: { status: "running" }, variant: variant7x7,
  })).rejects.toThrow(RangeError);
  await expect(strategy.calculateMove(empty.slice(0, 25), {
    aiSymbol: "O", opponentSymbol: "X", gameStatus: { status: "running" },
  })).rejects.toThrow(RangeError);
});

/** Plays expert against `opponent` to the end; returns whether expert avoided a loss. */
async function expertHolds(variant: "four-in-row-5x5" | "five-in-row-7x7" | "gomoku-15x15", opponent: AIConfig, seed: number) {
  const expert: AIConfig = { difficulty: "expert", seed };
  const other: AIConfig = { ...opponent, seed: seed + 100 };
  const expertIsO = seed % 2 === 0;
  const aiPlayers: readonly [AIConfig, AIConfig] = expertIsO ? [expert, other] : [other, expert];
  const game = new TicTacToe({ mode: "aivsai", variant, aiPlayers });
  const result = await game.run();
  game.dispose();
  if (result.status !== "success") throw new Error("Expected a finished game");
  return result.value.status === "draw" || result.value.winner === (expertIsO ? "O" : "X");
}

// Twelve full expert games per board; coverage instrumentation on CI makes the
// search several times slower than locally, so the default 5 s limit is too tight.
test.each(["four-in-row-5x5", "five-in-row-7x7", "gomoku-15x15"] as const)("expert never loses to random or easy players on %s", async (variant) => {
  for (const opponent of [{ engine: "random" }, { difficulty: "easy" }] satisfies AIConfig[]) {
    for (let seed = 0; seed < 6; seed++) expect(await expertHolds(variant, opponent, seed)).toBe(true);
  }
}, 20_000);

test("the presets get stronger with each level", () => {
  for (const presets of Object.values(HEURISTIC_CONFIG)) {
    for (const [index, difficulty] of AI_DIFFICULTIES.entries()) {
      const previous = AI_DIFFICULTIES[index - 1];
      if (previous === undefined) continue;
      expect(presets[difficulty].maxDepth).toBeGreaterThan(presets[previous].maxDepth);
      expect(presets[difficulty].mistakeRate).toBeLessThanOrEqual(presets[previous].mistakeRate);
    }
    expect(presets.expert.mistakeRate).toBe(0);
  }
});

/**
 * Every best move by plain negamax: no pruning, no forced moves, no table. The
 * engines take shortcuts that must not change what they find.
 */
function bestMovesWithoutShortcuts(board: readonly BoardField[], maxDepth: number): number[] {
  const position = new LinePosition(getLineGeometry(fourInRow5x5Strategy.descriptor), board, "X");
  const win = 1_000_000_000;
  const score = (depth: number, side: Side): number => {
    if (position.stones === board.length || position.isDrawn(side)) return 0;
    const waiting: Side = side === AI ? OPPONENT : AI;
    if (depth >= maxDepth) {
      if (position.threatsOf(side) > 0) return win - depth;
      if (position.hasDoubleThreat(waiting)) return depth + 1 - win;
      return side === AI ? position.score : -position.score;
    }
    return Math.max(...position.candidates(1).map((cell) => play(cell, depth, side)));
  };
  const play = (cell: number, depth: number, side: Side): number => {
    const won = position.place(cell, side);
    const result = won ? win - Math.max(depth, 1) : -score(depth + 1, side === AI ? OPPONENT : AI);
    position.remove(cell, side);
    return result;
  };
  const scored = position.candidates(1).map((cell) => ({ cell, score: play(cell, 0, AI) }));
  const best = Math.max(...scored.map(({ score: value }) => value));
  return scored.filter(({ score: value }) => value === best).map(({ cell }) => cell);
}

// The search without pruning takes over 5 s on a busy CI runner with coverage.
test("the shortcuts of the search keep every best move", () => {
  const variant = fourInRow5x5Strategy.descriptor;
  const random = mulberry32(5);
  let compared = 0;
  for (let game = 0; game < 40; game++) {
    let board: BoardField[] = Array.from({ length: 25 }, (_, cell) => cell + 1);
    for (let turn = 0; fourInRow5x5Strategy.getStatus(board).status === "running"; turn++) {
      const symbol = turn % 2 === 0 ? "O" : "X";
      // Late enough for a search without pruning, early enough for threats.
      if (symbol === "X" && turn >= 13) {
        const maxDepth = 5;
        const expected = bestMovesWithoutShortcuts(board, maxDepth);
        const settings = { maxDepth, mistakeRate: 0, deterministicTieBreak: false, radius: 1, threats: true };
        // The draw for the tie-break decides which of the best moves is returned.
        const actual = expected.map((_, index) =>
          chooseHeuristicMove(board, variant, "X", settings, () => (index + 0.5) / expected.length));
        expect(actual).toEqual(expected);
        compared++;
      }
      board = [...board];
      board[pickRandom(fourInRow5x5Strategy.getLegalMoves(board, symbol), random)] = symbol;
    }
  }
  expect(compared).toBeGreaterThan(50);
}, 20_000);

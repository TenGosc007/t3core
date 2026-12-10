import type { BoardField } from "@/game/types/Board.types";

import { expect, test } from "vitest";

import { alphaBeta } from "@/ai/engines/alphabeta/alphaBeta";

/** Scores `fields` for X (the AI) against O, from the given ply depth. */
function score(fields: BoardField[], options: { isMaximizing: boolean; depth?: number; maxDepth?: number }): number {
  return alphaBeta({
    fields,
    depth: options.depth ?? 0,
    alpha: -Infinity,
    beta: Infinity,
    isMaximizing: options.isMaximizing,
    aiSymbol: "X",
    opponentSymbol: "O",
    maxDepth: options.maxDepth ?? Infinity,
  });
}

// X has 0 and 1 and wins at 2; O has 3 and 4 and wins at 5.
const raceToWin: BoardField[] = ["X", "X", 3, "O", "O", 6, 7, 8, 9];

test("an available AI win scores positive, and an earlier win scores higher", () => {
  const now = score(raceToWin, { isMaximizing: true });
  const later = score(raceToWin, { isMaximizing: true, depth: 2 });
  expect(later).toBeGreaterThan(0);
  expect(now).toBeGreaterThan(later);
});

test("an opponent win scores negative, and a later loss scores higher", () => {
  const now = score(raceToWin, { isMaximizing: false });
  const later = score(raceToWin, { isMaximizing: false, depth: 2 });
  expect(now).toBeLessThan(0);
  expect(later).toBeGreaterThan(now);
});

test("a drawn board and the depth limit both score zero", () => {
  // X O X / X O X / O X O — no three in a row.
  expect(score(["X", "O", "X", "X", "O", "X", "O", "X", "O"], { isMaximizing: true })).toBe(0);
  expect(score([1, 2, 3, 4, 5, 6, 7, 8, 9], { isMaximizing: true, maxDepth: 0 })).toBe(0);
});

test("the search restores every simulated move", () => {
  const fields: BoardField[] = ["X", "O", 3, 4, 5, 6, 7, 8, 9];
  const before = [...fields];
  score(fields, { isMaximizing: true });
  expect(fields).toEqual(before);
});

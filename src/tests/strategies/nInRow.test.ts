import type { BoardField, PlayerSymbol } from "@/game/contracts";
import type { GameStrategy } from "@/strategies/strategies.types";

import { describe, expect, test } from "vitest";

import { mulberry32 } from "@/ai/rng";
import { classic3x3Strategy } from "@/strategies/variants/classic3x3";
import { fiveInRow7x7Strategy, fourInRow5x5Strategy, gomoku15x15Strategy } from "@/strategies/variants/nInRow";
import { createLineWindows } from "@/utils/lineWindows";

/** Builds a board from rows of `O`, `X` and `.` for an empty cell. */
function parse(...rows: string[]): BoardField[] {
  return [...rows.join("")].map((cell, index) => cell === "." ? index + 1 : cell === "O" ? "O" : "X");
}

/**
 * Whether some order of the remaining moves, alternating from the player to
 * move, produces a win. Exhaustive, so only for positions with few empty cells.
 */
function canStillWin(rules: GameStrategy, fields: BoardField[], toMove: PlayerSymbol): boolean {
  for (let index = 0; index < fields.length; index++) {
    const original = fields[index];
    if (typeof original !== "number") continue;
    fields[index] = toMove;
    const status = rules.getStatus(fields).status;
    const found = status === "win" ||
      (fields.some((field) => typeof field === "number") && canStillWin(rules, fields, toMove === "O" ? "X" : "O"));
    fields[index] = original;
    if (found) return true;
  }
  return false;
}

/** Rules that report only full-board draws, for the soundness check. */
function withFullBoardDraws(rules: GameStrategy): GameStrategy {
  return {
    ...rules,
    getStatus: (fields) => {
      const status = rules.getStatus(fields);
      return status.status === "draw" && fields.some((field) => typeof field === "number")
        ? { status: "running" }
        : status;
    },
  };
}

test("windows cover every row, column and diagonal run of the win length", () => {
  expect(createLineWindows(3, 3, 3)).toHaveLength(8);
  expect(createLineWindows(5, 5, 4)).toHaveLength(28);
  expect(createLineWindows(7, 7, 5)).toHaveLength(60);
  expect(createLineWindows(15, 15, 5)).toHaveLength(572);
  const windows = createLineWindows(5, 5, 4);
  expect(windows).toContainEqual([0, 1, 2, 3]);
  expect(windows).toContainEqual([1, 6, 11, 16]);
  expect(windows).toContainEqual([0, 6, 12, 18]);
  expect(windows).toContainEqual([4, 8, 12, 16]);
  expect(Object.isFrozen(windows) && windows.every(Object.isFrozen)).toBe(true);
});

describe.each([
  ["four-in-row-5x5", fourInRow5x5Strategy, 5, 4],
  ["five-in-row-7x7", fiveInRow7x7Strategy, 7, 5],
  ["gomoku-15x15", gomoku15x15Strategy, 15, 5],
] as const)("%s", (id, rules, size, length) => {
  test("describes its board, line rule and early draws", () => {
    expect(rules.descriptor).toEqual({
      id, rows: size, columns: size, winLength: length, lineRule: "at-least", drawRule: "no-winnable-line", smallBoards: null, markLimit: null,
    });
    expect(rules.boardSize).toBe(size * size);
    expect(Object.isFrozen(rules) && Object.isFrozen(rules.descriptor)).toBe(true);
  });

  test("a run of the win length wins in every direction and reports its frozen line", () => {
    const run = (start: number, step: number) => Array.from({ length }, (_, offset) => start + offset * step);
    for (const line of [run(1, 1), run(size, size), run(0, size + 1), run(size - 1, size - 1)]) {
      const fields: BoardField[] = Array.from({ length: size * size }, (_, index) => index + 1);
      for (const index of line) fields[index] = "X";
      const status = rules.getStatus(fields);
      expect(status).toEqual({ status: "win", winner: "X", reason: "line", lines: [line] });
      if (status.status !== "win") throw new Error("Expected a win");
      expect(Object.isFrozen(status.lines) && status.lines.every(Object.isFrozen)).toBe(true);
      expect(rules.getLegalMoves(fields, "O")).toEqual([]);
      expect(rules.isLegalMove(fields, 0, "O")).toBe(false);
    }
  });

  test("a run one short keeps the game running, and a longer run lists each window", () => {
    const fields: BoardField[] = Array.from({ length: size * size }, (_, index) => index + 1);
    for (let index = 0; index < length - 1; index++) fields[index] = "O";
    expect(rules.getStatus(fields)).toEqual({ status: "running" });
    fields[length - 1] = "O";
    fields[length] = "O";
    const status = rules.getStatus(fields);
    expect(status.status === "win" ? status.lines : null).toHaveLength(2);
  });

  test("legal moves are the empty cells while the game runs", () => {
    const fields: BoardField[] = Array.from({ length: size * size }, (_, index) => index + 1);
    fields[0] = "O";
    expect(rules.getLegalMoves(fields, "X")).toEqual(Array.from({ length: size * size - 1 }, (_, index) => index + 1));
    expect(rules.isLegalMove(fields, 0, "X")).toBe(false);
    expect(rules.isLegalMove(fields, size * size, "X")).toBe(false);
    expect(rules.isLegalMove(fields.slice(1), 1, "X")).toBe(false);
  });
});

// Random games on 15x15 almost never reach a draw with few empty cells; the
// rule is shared, so the smaller boards check it.
describe.each([
  ["four-in-row-5x5", fourInRow5x5Strategy, 5],
  ["five-in-row-7x7", fiveInRow7x7Strategy, 7],
] as const)("%s early draws", (_id, rules, size) => {
  test("an early draw never cuts off a win that the remaining moves could still reach", () => {
    // Random games until the first draw with few empty cells, checked exhaustively.
    const fullBoard = withFullBoardDraws(rules);
    let checked = 0;
    for (let seed = 0; checked < 40 && seed < 5000; seed++) {
      const random = mulberry32(seed);
      const fields: BoardField[] = Array.from({ length: size * size }, (_, index) => index + 1);
      let toMove: PlayerSymbol = "O";
      while (rules.getStatus(fields).status === "running") {
        const moves = rules.getLegalMoves(fields, toMove);
        fields[moves[Math.floor(random() * moves.length)] ?? 0] = toMove;
        toMove = toMove === "O" ? "X" : "O";
      }
      const empty = fields.filter((field) => typeof field === "number").length;
      if (rules.getStatus(fields).status !== "draw" || empty === 0 || empty > 7) continue;
      expect(canStillWin(fullBoard, fields, toMove)).toBe(false);
      checked++;
    }
    expect(checked).toBe(40);
  });
});

test("a draw is declared once every line holds both symbols", () => {
  const fields = parse("OX.OO", "OXOXO", "OOX.X", "XXXOO", "OXXXO");
  expect(fourInRow5x5Strategy.getStatus(fields)).toEqual({ status: "draw", reason: "position" });
  expect(fourInRow5x5Strategy.getLegalMoves(fields, "X")).toEqual([]);
  expect(fourInRow5x5Strategy.isLegalMove(fields, 2, "X")).toBe(false);
});

test("a line without opposing symbols is dead when its owner has too few moves left", () => {
  // X to move with two empty cells, so O has one move left; the column window
  // 4-9-14-19 holds no X but needs two more O.
  const fields = parse("OXOO.", "XXOXO", "XOOXO", "XOXX.", "OXOOX");
  expect([4, 9, 14, 19].some((index) => fields[index] === "X")).toBe(false);
  expect(fourInRow5x5Strategy.getStatus(fields)).toEqual({ status: "draw", reason: "position" });
});

test("classic 3x3 keeps full-board draws, even when no line is winnable", () => {
  const fields = parse("OXO", "OXX", "XO.");
  expect(classic3x3Strategy.descriptor.drawRule).toBe("full-board");
  expect(classic3x3Strategy.getStatus(fields)).toEqual({ status: "running" });
  expect(classic3x3Strategy.getLegalMoves(fields, "O")).toEqual([8]);
});

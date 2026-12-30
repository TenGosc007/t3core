import type { BoardField, BoardSnapshot, GameMove, PlayerSymbol } from "@/index";

import { describe, expect, test } from "vitest";

import { AI, OPPONENT } from "@/ai/engines/linePosition";
import { UltimatePosition } from "@/ai/engines/ultimatePosition";
import { mulberry32, pickRandom } from "@/ai/rng";
import { ultimateStrategy as rules } from "@/strategies/variants/ultimate";
import { SMALL_BOARD_CELLS, SMALL_BOARD_LINES, smallBoardOf, smallCellOf } from "@/strategies/variants/ultimateBoard";

const EMPTY: BoardSnapshot = Array.from({ length: 81 }, (_, cell) => cell + 1);

/** The cell at a position inside a small board, both from 0 to 8. */
function cellAt(board: number, position: number): number {
  const cell = SMALL_BOARD_CELLS[board]?.[position];
  if (cell === undefined) throw new Error(`No cell ${position} in small board ${board}`);
  return cell;
}

/** A board from nine small boards, each written as nine characters: `O`, `X` or `.`. */
function parse(...boards: string[]): BoardField[] {
  const fields: BoardField[] = [...EMPTY];
  boards.forEach((cells, board) => [...cells].forEach((symbol, position) => {
    if (symbol === "O" || symbol === "X") fields[cellAt(board, position)] = symbol;
  }));
  return fields;
}

const last = (player: PlayerSymbol, position: number): GameMove => ({ player, position });
const OPEN = ".........";
const O_WON = "OOO......";
const X_WON = "XXX......";
/** Full without a line. */
const FULL = "OXOOXXXOO";

test("cells map to small boards and back", () => {
  expect([0, 4, 8, 40, 80].map((cell) => [smallBoardOf(cell), smallCellOf(cell)])).toEqual([
    [0, 0], [1, 1], [2, 2], [4, 4], [8, 8],
  ]);
  for (let cell = 0; cell < 81; cell++) expect(cellAt(smallBoardOf(cell), smallCellOf(cell))).toBe(cell);
  expect(SMALL_BOARD_LINES[4]).toContainEqual([30, 40, 50]);
});

describe("where a move may go", () => {
  test("the first move goes anywhere", () => {
    expect(rules.getLegalMoves(EMPTY, "O", null)).toHaveLength(81);
    expect(rules.getUltimateState?.(EMPTY, null)).toEqual({ activeBoard: null, boards: Array(9).fill(null) });
  });

  test("a move names the small board of the next one", () => {
    const fields = parse("....O....");
    const move = last("O", cellAt(0, 4));
    expect(rules.getLegalMoves(fields, "X", move)).toEqual(SMALL_BOARD_CELLS[4]);
    expect(rules.isLegalMove(fields, cellAt(4, 0), "X", move)).toBe(true);
    expect(rules.isLegalMove(fields, cellAt(0, 0), "X", move)).toBe(false);
    expect(rules.getUltimateState?.(fields, move).activeBoard).toBe(4);
  });

  test.each([["won", O_WON, "O"], ["full", FULL, "draw"]])("a small board that is %s gives a free choice", (_, target, result) => {
    const fields = parse(target, "X........");
    const move = last("X", cellAt(1, 0));
    const legal = rules.getLegalMoves(fields, "O", move);
    expect(legal).toHaveLength(8 + 7 * 9);
    // Its empty cells stay closed.
    expect(legal.some((cell) => smallBoardOf(cell) === 0)).toBe(false);
    const state = rules.getUltimateState?.(fields, move);
    expect(state?.activeBoard).toBeNull();
    expect(state?.boards.slice(0, 2)).toEqual([result, null]);
  });

  test("a position with symbols needs its last move", () => {
    const fields = parse("O........");
    expect(() => rules.getLegalMoves(fields, "X")).toThrow(TypeError);
    expect(() => rules.isLegalMove(fields, 1, "X", null)).toThrow("ultimate-9x9 need the last move");
    expect(rules.getStatus(fields)).toEqual({ status: "running" });
  });

  test("rejects occupied cells, foreign indices and boards of another size", () => {
    const fields = parse("O........");
    const move = last("O", 0);
    for (const index of [0, -1, 81, 0.5]) expect(rules.isLegalMove(fields, index, "X", move)).toBe(false);
    expect(rules.isLegalMove([1, 2, 3], 0, "O", null)).toBe(false);
    expect(rules.getLegalMoves([1, 2, 3], "O", null)).toEqual([]);
  });
});

describe("result", () => {
  test("three small boards in a line win, and their completed lines are reported", () => {
    const fields = parse(O_WON, "X........", OPEN, OPEN, "...OOO...", OPEN, OPEN, OPEN, "O...O...O");
    const status = rules.getStatus(fields);
    expect(status).toEqual({
      status: "win", winner: "O", reason: "line",
      lines: [[0, 1, 2], [39, 40, 41], [cellAt(8, 0), cellAt(8, 4), cellAt(8, 8)]],
    });
    expect(rules.getLegalMoves(fields, "X", last("O", 80))).toEqual([]);
    expect(rules.getUltimateState?.(fields, last("O", 80)).activeBoard).toBeNull();
  });

  test("a small board that is won does not win the game, and neither do three out of line", () => {
    expect(rules.getStatus(parse(O_WON)).status).toBe("running");
    expect(rules.getStatus(parse(O_WON, O_WON, OPEN, OPEN, OPEN, O_WON)).status).toBe("running");
  });

  test("a line of cells across small boards means nothing", () => {
    const fields = parse("..O......", "OO.......");
    expect(rules.getStatus(fields).status).toBe("running");
    expect(rules.getUltimateState?.(fields, last("O", 3)).boards.slice(0, 2)).toEqual([null, null]);
  });

  test("the game is drawn once every line of small boards is blocked for both", () => {
    // O X O / O X X / X O and an open board: neither player has a line left.
    const blocked = [O_WON, X_WON, O_WON, O_WON, X_WON, X_WON, X_WON, O_WON];
    expect(rules.getStatus(parse(...blocked, OPEN))).toEqual({ status: "draw", reason: "position" });
    // With the last small board of a line still open, X can win the bottom row.
    const open = [O_WON, X_WON, O_WON, O_WON, O_WON, X_WON, X_WON, X_WON, OPEN];
    expect(rules.getStatus(parse(...open)).status).toBe("running");
    // Unless X has no line left inside it, and O none either.
    expect(rules.getStatus(parse(...open.slice(0, -1), "OXOOXX.O.")).status).toBe("running");
    expect(rules.getStatus(parse(...open.slice(0, -1), FULL))).toEqual({ status: "draw", reason: "position" });
  });
});

/**
 * Plays one random game on the rules and on the position of the engines, and
 * checks after every move that both agree. Returns the final status.
 */
function playBoth(random: () => number): "win" | "draw" {
  const fields = [...EMPTY];
  const position = new UltimatePosition(EMPTY, "O", null);
  let toMove: PlayerSymbol = "O";
  let lastMove: GameMove | null = null;
  let legal = rules.getLegalMoves(fields, toMove, lastMove);
  let status = rules.getStatus(fields);
  while (status.status === "running") {
    // A running game always offers a move.
    expect(legal).not.toEqual([]);
    expect(position.legalMoves()).toEqual(legal);
    expect(position.isDrawn()).toBe(false);
    const move: number = pickRandom(legal, random);
    expect(rules.isLegalMove(fields, move, toMove, lastMove)).toBe(true);
    fields[move] = toMove;
    lastMove = last(toMove, move);
    const won = position.place(move, toMove === "O" ? AI : OPPONENT);
    // Placing move by move gives the same position as reading the board.
    expect(new UltimatePosition(fields, "O", lastMove).score(AI)).toBe(position.score(AI));
    status = rules.getStatus(fields);
    expect(won).toBe(status.status === "win");
    toMove = toMove === "O" ? "X" : "O";
    legal = rules.getLegalMoves(fields, toMove, lastMove);
  }
  expect(legal).toEqual([]);
  expect(position.isDrawn()).toBe(status.status === "draw");
  return status.status;
}

test("random games keep the rules, the search position and the result consistent", () => {
  const random = mulberry32(5);
  const results = Array.from({ length: 100 }, () => playBoth(random));
  expect(new Set(results)).toEqual(new Set(["win", "draw"]));
});

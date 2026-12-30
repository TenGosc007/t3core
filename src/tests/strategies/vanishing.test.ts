import type { GameMove, VariantId } from "@/game/contracts";

import { describe, expect, test } from "vitest";

import { mulberry32, pickRandom } from "@/ai/rng";
import { Game } from "@/game/Game";
import { replayBoard } from "@/game/replayBoard";
import { resolveGameStrategy } from "@/strategies/strategies";

const SETUPS = [
  ["vanishing-3x3", 3, 3, 3], ["vanishing-5x5", 5, 4, 5], ["vanishing-7x7", 7, 5, 8],
] as const satisfies readonly (readonly [VariantId, number, number, number])[];

function play(game: Game, cells: readonly number[]): Game {
  for (const cell of cells) expect(game.savePlayerMove(cell)).toBe("success");
  return game;
}

const moves = (cells: readonly number[]): GameMove[] =>
  cells.map((position, ply) => ({ player: ply % 2 === 0 ? "O" : "X", position }));

/** Both players walk their three symbols around without a line; the position after six plies returns every six. */
const CYCLE = [0, 3, 1, 4, 5, 2];

test.each(SETUPS)("%s is %i by %i with its own win length and symbol limit", (variant, size, winLength, markLimit) => {
  expect(resolveGameStrategy({ variant }).descriptor).toEqual({
    id: variant, rows: size, columns: size, winLength, lineRule: "at-least", drawRule: "repetition",
    smallBoards: null, markLimit,
  });
});

test.each(SETUPS)("on %s the oldest symbol of a player vanishes with the next one", (variant, size, _win, limit) => {
  const rng = mulberry32(4);
  for (let round = 0; round < 20; round++) {
    const game = new Game({ variant });
    while (game.gameStatus.status === "running" && game.moves.length < 80) {
      const player = game.currentPlayer;
      const oldest = game.vanishing?.[player] ?? null;
      const own = game.moves.filter((move) => move.player === player);
      expect(oldest).toBe(own.length < limit ? null : own[own.length - limit]?.position);
      const move = pickRandom(game.getLegalMoves(), rng);
      expect(move).not.toBe(oldest);
      play(game, [move]);
      expect(game.removedCell).toBe(oldest);
      if (oldest !== null) expect(game.board[oldest]).toBe(oldest + 1);
      expect(game.board).toEqual(replayBoard(variant, game.moves));
    }
    for (const symbol of ["O", "X"] as const) {
      const live = game.moves.filter(({ player }) => player === symbol).slice(-limit).map(({ position }) => position);
      expect(game.board.flatMap((field, cell) => field === symbol ? [cell] : [])).toEqual(live.sort((a, b) => a - b));
    }
    expect(game.board).toHaveLength(size * size);
  }
});

test("the cell of the vanishing symbol is taken for its owner and free for the opponent", () => {
  const game = play(new Game({ variant: "vanishing-3x3" }), [0, 3, 1, 4, 5, 2]);
  expect(game.vanishing).toEqual({ O: 0, X: 3 });
  expect(game.getLegalMoves()).toEqual([6, 7, 8]);
  expect(game.savePlayerMove(0)).toBe("already_selected");
  // It is taken for the opponent too, until O has moved.
  expect(game.savePlayerMove(3)).toBe("already_selected");
  play(game, [6]);
  expect(game.getLegalMoves()).toEqual([0, 7, 8]);
  play(game, [0]);
  expect(game.board).toEqual([
    "X", "O", "X",
    4, "X", "O",
    "O", 8, 9,
  ]);
});

test("a line that needs the vanishing symbol does not win", () => {
  // O holds 0, 1 and 5. Playing 2 would complete the row, but 0 vanishes first.
  const game = play(new Game({ variant: "vanishing-3x3" }), [0, 4, 1, 3, 5, 8]);
  play(game, [2]);
  expect(game.gameStatus).toEqual({ status: "running" });
  expect(game.board[0]).toBe(1);
});

test("a line of the symbols that stay wins, and nothing vanishes any more", () => {
  const game = play(new Game({ variant: "vanishing-3x3" }), [4, 3, 0, 8, 1, 7, 2]);
  expect(game.gameStatus).toEqual({ status: "win", winner: "O", reason: "line", lines: [[0, 1, 2]] });
  expect(game.removedCell).toBe(4);
  expect(game.vanishing).toEqual({ O: null, X: null });
  expect(game.savePlayerMove(5)).toBe("game_not_running");
});

describe("repetition", () => {
  /** Cells of a game that returns to the same position; each player rotates four cells. */
  const O = [0, 1, 5, 6];
  const X = [3, 4, 2, 7];
  const cells = Array.from({ length: 60 }, (_, ply) => (ply % 2 === 0 ? O : X)[(ply >> 1) % 4] ?? 0);

  test("the third occurrence of a position is a draw", () => {
    const game = new Game({ variant: "vanishing-3x3" });
    let ply = 0;
    while (game.gameStatus.status === "running") play(game, [cells[ply++] ?? -1]);
    expect(game.gameStatus).toEqual({ status: "draw", reason: "position" });
    // Six plies fill both players' symbols, and the cycle has eight.
    expect(ply).toBe(6 + 8 + 8);
    expect(replayBoard("vanishing-3x3", game.moves)).toEqual(game.board);
    expect(() => replayBoard("vanishing-3x3", moves(cells.slice(0, ply + 1)))).toThrow("follows the end of the game");
  });

  test("undoing the draw reopens the game, and another move avoids it", () => {
    const game = play(new Game({ variant: "vanishing-3x3" }), cells.slice(0, 22));
    expect(game.backToMove(21)).toBe("success");
    expect(game.gameStatus).toEqual({ status: "running" });
    const other = game.getLegalMoves().find((cell) => cell !== cells[21]);
    play(game, [other ?? -1]);
    expect(game.gameStatus).not.toEqual({ status: "draw", reason: "position" });
  });

  test("the same cells in another order of age are another position", () => {
    const rules = resolveGameStrategy({ variant: "vanishing-3x3" });
    const board = replayBoard("vanishing-3x3", moves(cells.slice(0, 22 - 8)));
    expect(rules.getStatus(board, moves(cells.slice(0, 22)))).toEqual({ status: "draw", reason: "position" });
    expect(rules.getStatus(board)).toEqual({ status: "running" });
    const swapped = [...cells.slice(0, 22)];
    [swapped[0], swapped[2]] = [swapped[2] ?? 0, swapped[0] ?? 0];
    expect(rules.getStatus(board, moves(swapped))).toEqual({ status: "running" });
  });
});

test("going back restores vanished symbols and drops the undone moves", () => {
  const game = play(new Game({ variant: "vanishing-3x3" }), [...CYCLE, 6, 0]);
  const boards = [...Array(9).keys()].map((ply) => replayBoard("vanishing-3x3", game.moves.slice(0, ply)));
  for (let ply = 8; ply >= 0; ply--) {
    game.backToMove(ply);
    expect(game.board).toEqual(boards[ply]);
    expect(game.moves).toHaveLength(ply);
  }
  game.backToMove(7);
  expect(game.removedCell).toBe(0);
  expect(game.vanishing).toEqual({ O: 1, X: 3 });
});

test("replay finds a move after a win that a later move broke up", () => {
  // O wins with 0, 1, 2; the later moves would remove those symbols again.
  expect(() => replayBoard("vanishing-3x3", moves([0, 3, 1, 4, 2, 8, 5, 6, 7]))).toThrow(
    new RangeError("Move 5 follows the end of the game."),
  );
  expect(() => replayBoard("vanishing-3x3", moves([0, 3, 1, 4, 5, 2, 0]))).toThrow("takes an occupied cell: 0.");
});

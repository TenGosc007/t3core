import type { GameMove } from "@/index";

import { expect, test } from "vitest";

import { TicTacToe, VARIANT_IDS, replayBoard, replayPosition } from "@/index";

const O = (position: number): GameMove => ({ player: "O", position });
const X = (position: number): GameMove => ({ player: "X", position });

test("no moves give the empty board of each variant, with one-based labels", () => {
  for (const variant of VARIANT_IDS) {
    const board = replayBoard(variant, []);
    const { rows, columns } = TicTacToe.getCapabilities({ variant }).variant;
    expect(board).toHaveLength(rows * columns);
    expect(board.slice(0, 3)).toEqual([1, 2, 3]);
    expect(Object.isFrozen(board)).toBe(true);
    expect(board).toEqual(new TicTacToe({ mode: "pvp", variant }).getSnapshot().board);
  }
});

test("replaying a prefix of the moves gives the board at every undo target", async () => {
  const game = new TicTacToe({ mode: "pvp", variant: "four-in-row-5x5" });
  await game.start();
  const boards = [game.getSnapshot().board];
  for (const move of [12, 6, 13, 7, 14, 8, 11]) {
    expect((await game.playMove(move)).status).toBe("success");
    boards.push(game.getSnapshot().board);
  }
  const { moves, undoTargets, variant, gameStatus } = game.getSnapshot();
  expect(gameStatus.status).toBe("win");
  for (const target of [...undoTargets, moves.length]) {
    expect(replayBoard(variant, moves.slice(0, target))).toEqual(boards[target]);
  }
  game.dispose();
});

test("a finished AI game replays to its final board, and the input stays unchanged", async () => {
  const game = new TicTacToe({
    mode: "aivsai", variant: "gomoku-15x15", aiPlayers: [{ engine: "random", seed: 3 }, { engine: "random", seed: 4 }],
  });
  await game.run();
  const { moves, board, variant } = game.getSnapshot();
  const copy = [...moves];
  const replayed = replayBoard(variant, moves);
  expect(replayed).toEqual(board);
  expect(replayed).not.toBe(board);
  expect(moves).toEqual(copy);
  game.dispose();
});

test.each(VARIANT_IDS)("replaying the moves of a %s game gives the fields of its snapshots", async (variant) => {
  const game = new TicTacToe({
    mode: "aivsai", variant, aiPlayers: [{ engine: "random", seed: 5 }, { engine: "random", seed: 6 }],
  });
  const snapshots = [game.getSnapshot()];
  while (game.getSnapshot().phase !== "finished") {
    expect((await game.step()).status).toBe("success");
    snapshots.push(game.getSnapshot());
  }
  const { moves } = game.getSnapshot();
  // Random games with vanishing symbols can be long, and each replay starts from the first move.
  for (const { board, currentPlayer, gameStatus, ultimate, vanishing, movesCount } of [...snapshots.slice(0, 40), ...snapshots.slice(-10)]) {
    expect(replayPosition(variant, moves.slice(0, movesCount)))
      .toEqual({ board, currentPlayer, gameStatus, ultimate, vanishing });
  }
  game.dispose();
});

test("a replayed position is frozen, and a finished one has no symbol left to vanish", () => {
  const win = [O(0), X(3), O(1), X(4), O(2)];
  const position = replayPosition("vanishing-3x3", win);
  expect(position).toMatchObject({
    currentPlayer: "X", gameStatus: { status: "win", winner: "O" }, ultimate: null, vanishing: { O: null, X: null },
  });
  const { ultimate } = replayPosition("ultimate-9x9", [O(10)]);
  expect(ultimate?.activeBoard).toBe(4);
  const parts = [position, position.board, position.gameStatus, position.vanishing, ultimate, ultimate?.boards];
  expect(parts.every(Object.isFrozen)).toBe(true);
});

test("a replayed position draws by repetition and refuses the moves replayBoard refuses", () => {
  // Each player rotates four cells: the position after six plies returns every eight.
  const cycle = [O(0), X(3), O(1), X(4), O(5), X(2), O(6), X(7)];
  const moves = [...cycle, ...cycle, ...cycle].slice(0, 22);
  expect(replayPosition("vanishing-3x3", moves.slice(0, 21)))
    .toMatchObject({ gameStatus: { status: "running" }, vanishing: { O: 0, X: 7 } });
  expect(replayPosition("vanishing-3x3", moves))
    .toMatchObject({ gameStatus: { status: "draw", reason: "position" }, vanishing: { O: null, X: null } });
  expect(() => replayPosition("classic-3x3", [O(4), X(4)])).toThrow(new RangeError("Move 1 takes an occupied cell: 4."));
  // @ts-expect-error Unknown variant ID.
  expect(() => replayPosition("classic-4x4", [])).toThrow(RangeError);
  // @ts-expect-error Moves must be an array.
  expect(() => replayPosition("classic-3x3", null)).toThrow(TypeError);
});

test("moves that break the rules throw a RangeError naming the move", () => {
  expect(() => replayBoard("classic-3x3", [X(0)])).toThrow(new RangeError("Move 0 must be played by O."));
  expect(() => replayBoard("classic-3x3", [O(0), O(1)])).toThrow(new RangeError("Move 1 must be played by X."));
  expect(() => replayBoard("classic-3x3", [O(4), X(4)])).toThrow(new RangeError("Move 1 takes an occupied cell: 4."));
  expect(() => replayBoard("classic-3x3", [O(9)])).toThrow(new RangeError("Move 0 is outside the board: 9."));
  expect(() => replayBoard("classic-3x3", [O(-1)])).toThrow(RangeError);
  const win = [O(0), X(3), O(1), X(4), O(2)];
  expect(replayBoard("classic-3x3", win)).toEqual(["O", "O", "O", "X", "X", 6, 7, 8, 9]);
  expect(() => replayBoard("classic-3x3", [...win, X(5)]))
    .toThrow(new RangeError("Move 5 follows the end of the game."));
});

test("an unknown variant throws a RangeError and malformed moves a TypeError", () => {
  // @ts-expect-error Unknown variant ID.
  expect(() => replayBoard("classic-4x4", [])).toThrow(new RangeError("Unsupported game variant: classic-4x4"));
  const custom = { ...TicTacToe.getCapabilities().variant, id: "classic-4x4" };
  expect(() => replayBoard(custom, [])).toThrow(new RangeError("Unsupported game variant: classic-4x4"));
  // @ts-expect-error A variant is required.
  expect(() => replayBoard(null, [])).toThrow(RangeError);
  // @ts-expect-error Moves must be an array.
  expect(() => replayBoard("classic-3x3", { length: 0 })).toThrow(TypeError);
  // @ts-expect-error A move is an object.
  expect(() => replayBoard("classic-3x3", [4])).toThrow(new TypeError("Move 0 must be a { player, position } object."));
  // @ts-expect-error Unknown player symbol.
  expect(() => replayBoard("classic-3x3", [{ player: "Z", position: 0 }])).toThrow(TypeError);
  expect(() => replayBoard("classic-3x3", [O(1.5)])).toThrow(new TypeError("Move 0 has a non-integer position."));
});

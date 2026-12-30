import { expect, test } from "vitest";

import { replayBoard, summarizeGame, TicTacToe, type GameSessionEventPayload } from "@/index";

const CELLS = [0, 3, 1, 4, 5, 2];

test("a snapshot names the symbols that vanish next, and the move event the removed cell", async () => {
  const game = new TicTacToe({ mode: "pvp", variant: "vanishing-3x3" });
  const events: GameSessionEventPayload<"move">[] = [];
  game.on("move", (move) => { events.push(move); });
  await game.start();
  expect(game.snapshot.vanishing).toEqual({ O: null, X: null });
  for (const cell of CELLS) await game.playMove(cell);
  const state = game.getSnapshot();
  expect(state.variant.markLimit).toBe(3);
  expect(state.vanishing).toEqual({ O: 0, X: 3 });
  expect(Object.isFrozen(state.vanishing)).toBe(true);
  expect(state.vanishing?.[state.currentPlayer]).toBe(0);
  expect(state.legalMoves).toEqual([6, 7, 8]);
  expect(await game.playMove(0)).toEqual({ status: "rejected", reason: "already_selected" });

  await game.playMove(6);
  expect(events.map(({ removed }) => removed)).toEqual([null, null, null, null, null, null, 0]);
  expect(events[6]).toEqual({ player: "O", position: 6, removed: 0 });
  // Seven moves, six symbols.
  expect(game.snapshot).toMatchObject({ movesCount: 7, vanishing: { O: 1, X: 3 }, undoTargets: [0, 1, 2, 3, 4, 5, 6] });
  expect(game.snapshot.board.filter((field) => typeof field === "string")).toHaveLength(6);

  const { vanishing } = game.snapshot;
  game.stop();
  expect(game.snapshot.vanishing).toBe(vanishing);
  game.undo();
  expect(game.snapshot.board).toEqual(state.board);
  expect(game.snapshot.vanishing).toEqual(state.vanishing);
  game.undoTo(2);
  expect(game.snapshot.board).toEqual(replayBoard("vanishing-3x3", state.moves.slice(0, 2)));
  game.dispose();
});

test("other variants have no vanishing symbols", async () => {
  const game = new TicTacToe({ mode: "pvp" });
  const removed: (number | null)[] = [];
  game.on("move", (move) => { removed.push(move.removed); });
  await game.start();
  await game.playMove(4);
  expect(game.snapshot.vanishing).toBeNull();
  expect(game.snapshot.variant.markLimit).toBeNull();
  expect(removed).toEqual([null]);
  game.dispose();
});

test("a singleplayer game undoes the human's decision across a vanished symbol", async () => {
  const game = new TicTacToe({ mode: "singleplayer", variant: "vanishing-5x5", ai: { engine: "random", seed: 1 } });
  await game.start();
  const boards = [game.snapshot.board];
  while (game.snapshot.movesCount < 16) {
    const [cell = -1] = game.snapshot.legalMoves;
    await game.playMove(cell);
    if (game.snapshot.phase !== "human-turn") break;
    boards.push(game.snapshot.board);
  }
  expect(game.snapshot.movesCount).toBeGreaterThan(10);
  for (const board of boards.reverse().slice(game.snapshot.phase === "finished" ? 0 : 1)) {
    expect(game.undo()).toMatchObject({ status: "success" });
    expect(game.snapshot.board).toEqual(board);
  }
  expect(game.snapshot).toMatchObject({ movesCount: 0, canUndo: false });
  game.dispose();
});

test("the summary counts every move but only the symbols left on the board", async () => {
  const game = new TicTacToe({ mode: "pvp", variant: "vanishing-3x3" });
  await game.start();
  for (const cell of [4, 3, 0, 8, 1, 7, 2]) await game.playMove(cell);
  expect(game.snapshot).toMatchObject({
    phase: "finished", gameStatus: { status: "win", winner: "O", reason: "line", lines: [[0, 1, 2]] }, vanishing: { O: null, X: null },
  });
  expect(summarizeGame(game.snapshot)).toMatchObject({
    result: "win", totalMoves: 7, movesToWin: 4,
    players: { O: { moves: 4, cells: [0, 1, 2], boardShare: 3 / 9 }, X: { moves: 3, cells: [3, 7, 8] } },
    board: { occupiedCells: 6, emptyCells: 3, fillRatio: 6 / 9 },
  });
  game.dispose();
});

test.each(["vanishing-3x3", "vanishing-5x5", "vanishing-7x7"] as const)("%s runs AI against AI to a result", async (variant) => {
  const { aiEngines, modes } = TicTacToe.getCapabilities({ variant });
  expect(aiEngines.map(({ id }) => id)).toEqual(["alphabeta", "mcts", "random"]);
  expect(modes).toEqual(["pvp", "singleplayer", "aivsai", "remote"]);
  const game = new TicTacToe({
    mode: "aivsai", variant,
    aiPlayers: [{ engine: "alphabeta", difficulty: "hard", seed: 1 }, { engine: "random", seed: 2 }],
  });
  expect(await game.run()).toMatchObject({ status: "success" });
  expect(summarizeGame(game.snapshot)?.variant).toBe(variant);
  game.dispose();
});

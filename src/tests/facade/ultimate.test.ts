import type { AIConfig, GameMove } from "@/index";

import { expect, test, vi } from "vitest";

import { mulberry32, pickRandom } from "@/ai/rng";
import { AI_DIFFICULTIES, replayBoard, summarizeGame, TicTacToe } from "@/index";

const variant = "ultimate-9x9";

async function startPvp(...moves: number[]) {
  const game = new TicTacToe({ mode: "pvp", variant });
  await game.start();
  for (const move of moves) expect(await game.playMove(move)).toMatchObject({ status: "success" });
  return game;
}

/** Plays legal moves, always the first one, until the game ends. */
async function finishPvp(game: Awaited<ReturnType<typeof startPvp>>) {
  for (;;) {
    const [move] = game.snapshot.legalMoves;
    if (move === undefined) return;
    expect(await game.playMove(move)).toMatchObject({ status: "success" });
  }
}

test("the descriptor names the small boards, which the other variants lack", () => {
  const variants = TicTacToe.getVariants();
  expect(variants.find(({ id }) => id === variant)).toEqual({
    id: variant, rows: 9, columns: 9, winLength: 3, lineRule: "at-least", drawRule: "no-winnable-line",
    smallBoards: { rows: 3, columns: 3 }, markLimit: null,
  });
  expect(variants.filter(({ smallBoards }) => smallBoards !== null)).toHaveLength(1);
  const { modes, aiEngines } = TicTacToe.getCapabilities({ variant });
  expect(modes).toEqual(["pvp", "singleplayer", "aivsai", "remote"]);
  expect(aiEngines.map(({ id }) => id)).toEqual(["alphabeta", "mcts", "random"]);
});

test("the snapshot shows where to play, and another small board is refused", async () => {
  const game = await startPvp(10);
  expect(game.snapshot.ultimate).toEqual({ activeBoard: 4, boards: Array(9).fill(null) });
  expect(game.snapshot.legalMoves).toEqual([30, 31, 32, 39, 40, 41, 48, 49, 50]);
  const before = game.snapshot;
  expect(await game.playMove(0)).toEqual({ status: "rejected", reason: "wrong_small_board" });
  expect(game.snapshot).toBe(before);
  game.dispose();
  const classic = new TicTacToe({ mode: "pvp" });
  expect(classic.snapshot.ultimate).toBeNull();
  classic.dispose();
});

test("every refused empty cell of whole games names its reason", async () => {
  const seen = new Set<string>();
  for (const seed of [1, 2, 3]) {
    const game = await startPvp();
    const rng = mulberry32(seed);
    while (game.snapshot.canPlay) {
      const before = game.snapshot;
      const { board, legalMoves, ultimate } = before;
      // A directed player hears about the wrong board first, also when the chosen one is closed.
      const reason = ultimate?.activeBoard === null ? "small_board_closed" : "wrong_small_board";
      for (const [cell, field] of board.entries()) {
        if (typeof field !== "number" || legalMoves.includes(cell)) continue;
        expect(await game.playMove(cell)).toEqual({ status: "rejected", reason });
        seen.add(reason);
      }
      expect(game.snapshot).toBe(before);
      await game.playMove(pickRandom(legalMoves, rng));
    }
    game.dispose();
  }
  expect([...seen].sort()).toEqual(["small_board_closed", "wrong_small_board"]);
});

test("undo and restart bring back the small board to play in", async () => {
  const game = await startPvp(10, 30);
  expect(game.snapshot.ultimate?.activeBoard).toBe(0);
  game.undo();
  expect(game.snapshot.ultimate?.activeBoard).toBe(4);
  expect(game.snapshot.legalMoves).toHaveLength(9);
  game.undoTo(0);
  expect(game.snapshot.ultimate?.activeBoard).toBeNull();
  await game.playMove(40);
  await game.restart();
  expect(game.snapshot.legalMoves).toHaveLength(81);
  expect(game.snapshot.ultimate?.activeBoard).toBeNull();
  game.dispose();
});

test("the ultimate state is frozen and keeps its reference while the board is unchanged", async () => {
  const game = new TicTacToe({ mode: "aivsai", variant, aiPlayers: [{ engine: "random", seed: 1 }, { engine: "random", seed: 2 }] });
  await game.step();
  const { ultimate, phase } = game.snapshot;
  expect(Object.isFrozen(ultimate) && Object.isFrozen(ultimate?.boards)).toBe(true);
  game.stop();
  expect(game.snapshot.phase).not.toBe(phase);
  expect(game.snapshot.ultimate).toBe(ultimate);
  await game.step();
  expect(game.snapshot.ultimate).not.toBe(ultimate);
  game.dispose();
});

test("a finished game replays, rejects a move outside the open small boards and has a summary", async () => {
  const game = await startPvp();
  await finishPvp(game);
  const { moves, board, gameStatus, ultimate } = game.snapshot;
  expect(gameStatus.status).not.toBe("running");
  expect(ultimate?.activeBoard).toBeNull();
  expect(replayBoard(variant, moves)).toEqual(board);
  const wrong: GameMove[] = [{ player: "O", position: 10 }, { player: "X", position: 0 }];
  expect(() => replayBoard(variant, wrong)).toThrow("Move 1 is not in a small board open to it: 0.");
  const summary = summarizeGame(game.snapshot);
  expect(summary).toMatchObject({ variant, totalMoves: moves.length, board: { totalCells: 81 } });
  game.dispose();
});

test("the summary lists the small boards each player won", async () => {
  const game = new TicTacToe({ mode: "aivsai", variant, aiPlayers: [{ engine: "random", seed: 1 }, { difficulty: "hard", seed: 1 }] });
  await game.run();
  const { ultimate, gameStatus } = game.snapshot;
  const summary = summarizeGame(game.snapshot);
  const { O, X } = summary?.players ?? {};
  for (const [symbol, player] of [["O", O], ["X", X]] as const) {
    expect(player?.smallBoardsWon).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].filter((board) => ultimate?.boards[board] === symbol));
    expect(Object.isFrozen(player?.smallBoardsWon)).toBe(true);
  }
  const winner = gameStatus.status === "win" ? summary?.players[gameStatus.winner] : undefined;
  expect(winner?.smallBoardsWon?.length).toBeGreaterThanOrEqual(3);
  game.dispose();
});

const engines: AIConfig[] = [
  ...AI_DIFFICULTIES.map((difficulty): AIConfig => ({ engine: "alphabeta", difficulty, seed: 1 })),
  { engine: "alphabeta", difficulty: "custom", custom: { maxDepth: 3, mistakeRate: 0.5 }, seed: 1 },
  { engine: "mcts", difficulty: "easy", seed: 1 },
  { engine: "mcts", difficulty: "custom", custom: { iterations: 300 }, seed: 1 },
  { engine: "random", seed: 1 },
];

test.each(engines)("an engine plays whole games legally and repeats them from its seed: %o", async (config) => {
  const finish = async () => {
    const game = new TicTacToe({ mode: "aivsai", variant, aiPlayers: [config, { engine: "random", seed: 9 }] });
    expect(await game.run()).toMatchObject({ status: "success" });
    const { moves } = game.snapshot;
    game.dispose();
    return moves;
  };
  expect(await finish()).toEqual(await finish());
}, 20_000);

test.each([["alphabeta", "expert"], ["mcts", "hard"]] as const)("%s %s beats random moves", async (engine, difficulty) => {
  for (const seed of [1, 2]) {
    const game = new TicTacToe({
      mode: "aivsai", variant, aiPlayers: [{ engine: "random", seed }, { engine, difficulty, seed }],
    });
    expect(await game.run()).toMatchObject({ status: "success", value: { status: "win", winner: "X" } });
    game.dispose();
  }
}, 30_000);

test("a custom alpha-beta search accepts depths from 1 to 6", () => {
  const build = (maxDepth: number) => () => new TicTacToe({
    mode: "singleplayer", variant, ai: { difficulty: "custom", custom: { maxDepth } },
  }).dispose();
  expect(build(6)).not.toThrow();
  expect(build(7)).toThrow(RangeError);
});

test("singleplayer answers in the small board the human points to", async () => {
  const game = new TicTacToe({ mode: "singleplayer", variant, ai: { difficulty: "hard", seed: 1 } });
  await game.start();
  const onMove = vi.fn();
  game.on("move", onMove);
  await game.playMove(40);
  const reply = game.snapshot.moves[1]?.position ?? -1;
  expect([30, 31, 32, 39, 41, 48, 49, 50]).toContain(reply);
  expect(onMove).toHaveBeenCalledTimes(2);
  game.dispose();
});

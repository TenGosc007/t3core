import type { GameMove, PlayerSymbol, VariantId } from "@/game/contracts";

import { expect, test } from "vitest";

import { AlphaBetaStrategy } from "@/ai/engines/alphabeta/AlphaBetaStrategy";
import { AI, OPPONENT } from "@/ai/engines/linePosition";
import { MCTSStrategy } from "@/ai/engines/mcts/MCTSStrategy";
import { VanishingPosition } from "@/ai/engines/vanishingPosition";
import { mulberry32, pickRandom } from "@/ai/rng";
import { otherSymbol } from "@/game/constants";
import { Game } from "@/game/Game";
import { resolveGameStrategy } from "@/strategies/strategies";

import { movesOf, solveVanishing3x3 } from "./solveVanishing3x3";

const VARIANTS = ["vanishing-3x3", "vanishing-5x5", "vanishing-7x7"] as const satisfies readonly VariantId[];

/** A game with the given cells played in turn. */
function gameAfter(variant: VariantId, cells: readonly number[]): Game {
  const game = new Game({ variant });
  for (const cell of cells) expect(game.savePlayerMove(cell)).toBe("success");
  return game;
}

const contextOf = (game: Game) => ({
  aiSymbol: game.currentPlayer, opponentSymbol: otherSymbol(game.currentPlayer), gameStatus: game.gameStatus,
  variant: game.variant, rules: game.rules, lastMove: game.lastMove, moves: game.moves,
});

const finished = (game: Game) => game.gameStatus.status !== "running";

const positionOf = (game: Game, aiSymbol: PlayerSymbol = game.currentPlayer) =>
  new VanishingPosition(game.board, game.variant, aiSymbol, game.moves);

/** Cells where the next move of `player` wins by the public rules, whoever is to move. */
function winningCells(variant: VariantId, moves: readonly GameMove[], player: PlayerSymbol): number[] {
  const rules = resolveGameStrategy({ variant });
  const limit = rules.descriptor.markLimit ?? 0;
  const live = (symbol: PlayerSymbol, keep: number) =>
    moves.filter((move) => move.player === symbol).slice(-keep).map(({ position }) => position);
  const before = new Set([...live("O", limit), ...live("X", limit)]);
  return Array.from({ length: rules.boardSize }, (_, cell) => cell).filter((cell) => {
    if (before.has(cell)) return false;
    const board = Array.from({ length: rules.boardSize }, (_, index): number | PlayerSymbol => index + 1);
    for (const own of live(player, limit - 1)) board[own] = player;
    for (const other of live(otherSymbol(player), limit)) board[other] = otherSymbol(player);
    board[cell] = player;
    return rules.getStatus(board).status === "win";
  });
}

/** Compares the threats the engine reads for the player to move with the public rules. */
function expectThreats(variant: VariantId, game: Game, position: VanishingPosition): void {
  const player = game.currentPlayer;
  const side = player === "O" ? AI : OPPONENT;
  const wins = winningCells(variant, game.moves, player);
  expect(wins.includes(position.winningCell(side))).toBe(wins.length > 0);
  if (wins.length > 0) return;
  // A move stops the opponent exactly when no winning cell remains after it.
  const legal = game.getLegalMoves();
  const saving = legal.filter((cell) =>
    winningCells(variant, [...game.moves, { player, position: cell }], otherSymbol(player)).length === 0);
  const defense = position.defense(side);
  const expected = { none: legal, block: defense.kind === "block" ? [defense.cell] : [], lost: [] }[defense.kind];
  expect(saving).toEqual(expected);
}

test.each(VARIANTS)("the engine position of %s follows the rules through random games", (variant) => {
  const rng = mulberry32(11);
  for (let round = 0; round < (variant === "vanishing-7x7" ? 3 : 12); round++) {
    const game = new Game({ variant });
    const tracked = positionOf(game, "O");
    for (let ply = 0; ply < 60 && !finished(game); ply++) {
      const side = game.currentPlayer === "O" ? AI : OPPONENT;
      const fresh = positionOf(game, "O");
      expect(tracked.line).toEqual(fresh.line);
      expect(tracked.oldest(side)).toBe(game.vanishing?.[game.currentPlayer] ?? -1);
      expect(tracked.candidates(2).every((cell) => game.isLegalMove(cell))).toBe(true);

      expectThreats(variant, game, tracked);
      const move = pickRandom(game.getLegalMoves(), rng);
      tracked.place(move, side);
      tracked.undo(side);
      expect(tracked.line).toEqual(fresh.line);
      const won = tracked.place(move, side);
      game.savePlayerMove(move);
      expect(won).toBe(game.snapshot.gameStatus.status === "win");
    }
  }
}, 30_000);

test("a position whose moves do not lead to the board is refused", () => {
  const game = gameAfter("vanishing-3x3", [0, 4, 1]);
  expect(() => new VanishingPosition(game.board, game.variant, "X", [])).toThrow(TypeError);
  expect(() => new VanishingPosition(game.board, game.variant, "X", game.moves.slice(1))).toThrow(TypeError);
});

test("expert plays vanishing-3x3 perfectly", async () => {
  const { states, valueOf, valueAfter } = solveVanishing3x3();
  expect(states).toHaveLength(66682);
  // O wins by force, but only from the middle of an edge.
  expect(valueOf({ own: [], other: [] })).toBe(13);
  const rng = mulberry32(3);
  const strategy = new AlphaBetaStrategy({ difficulty: "expert", seed: 5 });
  const sample = [{ own: [], other: [] }, ...Array.from({ length: 150 }, () => pickRandom(states, rng))];
  for (const state of sample) {
    const { moves } = movesOf(state);
    const game = gameAfter("vanishing-3x3", moves.map(({ position }) => position));
    const move = await strategy.calculateMove(game.board, contextOf(game));
    // Also the fastest win and the longest defense.
    expect(valueAfter(state, move)).toBe(valueOf(state));
  }
}, 30_000);

test.each([
  ["alpha-beta", () => new AlphaBetaStrategy({ difficulty: "expert", seed: 1 })],
  ["MCTS", () => new MCTSStrategy({ difficulty: "expert", seed: 1 })],
] as const)("%s wins, blocks, and ignores a line that is about to break up", async (_name, create) => {
  const expert = create();
  // O has 0 and 1 and completes the row with its third symbol.
  const win = gameAfter("vanishing-3x3", [0, 4, 1, 8]);
  expect(await expert.calculateMove(win.board, contextOf(win))).toBe(2);
  // X must stop the same row.
  const block = gameAfter("vanishing-3x3", [0, 4, 1]);
  expect(await expert.calculateMove(block.board, contextOf(block))).toBe(2);
  // O's 0, 1 look one short, but 0 vanishes with the next move, so cell 2 does not win.
  const broken = gameAfter("vanishing-3x3", [0, 4, 1, 3, 5, 7]);
  expect(broken.vanishing).toEqual({ O: 0, X: 4 });
  expect(positionOf(broken).winningCell(AI)).toBe(-1);
});

test.each(VARIANTS)("every engine finishes seeded games on %s with legal moves", async (variant) => {
  const settings = { iterations: 60, exploration: 1.4 };
  const strategies = [
    new AlphaBetaStrategy({ difficulty: "normal", seed: 2 }), new MCTSStrategy({ difficulty: "custom", custom: settings, seed: 2 }),
    new AlphaBetaStrategy({ difficulty: "hard", seed: 3 }), new MCTSStrategy({ difficulty: "easy", seed: 3 }),
  ];
  for (const [o, x] of [[0, 1], [2, 3], [3, 0]] as const) {
    const game = new Game({ variant });
    while (game.gameStatus.status === "running" && game.moves.length < 300) {
      const strategy = strategies[game.currentPlayer === "O" ? o : x];
      if (strategy === undefined) throw new Error("Missing strategy.");
      const before = game.board;
      expect(game.savePlayerMove(await strategy.calculateMove(game.board, contextOf(game)))).toBe("success");
      expect(Object.isFrozen(before)).toBe(true);
    }
    expect(game.moves.length).toBeGreaterThan(4);
  }
});

test("a seed reproduces the moves of a level", async () => {
  const game = gameAfter("vanishing-5x5", [12, 6, 13, 7, 18]);
  const choose = (create: () => AlphaBetaStrategy | MCTSStrategy) => create().calculateMove(game.board, contextOf(game));
  for (const create of [
    () => new AlphaBetaStrategy({ difficulty: "expert", seed: 9 }), () => new MCTSStrategy({ difficulty: "hard", seed: 9 }),
  ]) expect(await choose(create)).toBe(await choose(create));
});

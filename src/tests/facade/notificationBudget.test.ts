import type { SessionSnapshot } from "@/index";

import { expect, test } from "vitest";

import { TicTacToe } from "@/index";

/**
 * Every subscriber notification is a render in an application, so each action
 * publishes exactly the snapshots its state changes need, and refused or
 * no-op actions publish nothing. These counts are a contract: a change that
 * adds a publication makes every board re-render once more per move.
 */
function observe(game: { subscribe(callback: () => void): () => void; getSnapshot(): SessionSnapshot }) {
  const published: SessionSnapshot[] = [];
  game.subscribe(() => published.push(game.getSnapshot()));
  return {
    /** Runs an action and returns the phases it published. */
    async phasesOf(action: () => unknown): Promise<string[]> {
      const before = published.length;
      await action();
      const phases = published.slice(before).map((snapshot) => snapshot.phase);
      // Each publication carries a new snapshot reference: a repeated reference would be a wasted render.
      expect(new Set(published.slice(before)).size).toBe(phases.length);
      return phases;
    },
  };
}

test("PvP publishes one snapshot per state change and nothing for refusals, no-ops or reads", async () => {
  const game = new TicTacToe({ mode: "pvp" });
  const { phasesOf } = observe(game);
  expect(await phasesOf(() => game.start())).toEqual(["human-turn"]);
  expect(await phasesOf(() => game.start())).toEqual([]);
  expect(await phasesOf(() => game.playMove(4))).toEqual(["human-turn"]);
  expect(await phasesOf(() => game.playMove(4))).toEqual([]);
  expect(await phasesOf(() => game.playMove(-1))).toEqual([]);
  expect(await phasesOf(() => game.undoTo(game.movesCount))).toEqual([]);
  expect(await phasesOf(() => { game.getSnapshot(); return game.snapshot; })).toEqual([]);
  expect(await phasesOf(() => game.stop())).toEqual(["paused"]);
  expect(await phasesOf(() => game.stop())).toEqual([]);
  expect(await phasesOf(() => game.start())).toEqual(["human-turn"]);
  expect(await phasesOf(() => game.undo())).toEqual(["human-turn"]);
  expect(await phasesOf(() => game.undo())).toEqual([]);
  expect(await phasesOf(() => game.restart())).toEqual(["idle", "human-turn"]);
  expect(await phasesOf(() => game.dispose())).toEqual(["disposed"]);
  expect(await phasesOf(() => game.dispose())).toEqual([]);
});

test("singleplayer publishes the human move with the thinking phase and the reply with the next turn", async () => {
  const asO = new TicTacToe({ mode: "singleplayer", ai: { engine: "random", seed: 1 } });
  const first = observe(asO);
  expect(await first.phasesOf(() => asO.start())).toEqual(["human-turn"]);
  expect(await first.phasesOf(() => asO.playMove(4))).toEqual(["ai-thinking", "human-turn"]);
  asO.dispose();

  const asX = new TicTacToe({ mode: "singleplayer", humanSymbol: "X", ai: { engine: "random", seed: 1 } });
  const second = observe(asX);
  expect(await second.phasesOf(() => asX.start())).toEqual(["ai-thinking", "human-turn"]);
  expect(await second.phasesOf(() => asX.restart())).toEqual(["idle", "ai-thinking", "human-turn"]);
  asX.dispose();
});

test("AI vs AI publishes one snapshot per move plus the thinking phase it starts in", async () => {
  const game = new TicTacToe({ mode: "aivsai", aiPlayers: [{ engine: "random", seed: 1 }, { engine: "random", seed: 2 }] });
  const { phasesOf } = observe(game);
  expect(await phasesOf(() => game.step())).toEqual(["ai-thinking", "ai-ready"]);
  const before = game.movesCount;
  const phases = await phasesOf(() => game.run());
  expect(phases).toHaveLength(game.movesCount - before + 1);
  expect(phases[0]).toBe("ai-thinking");
  expect(phases[phases.length - 1]).toBe("finished");
  expect(await phasesOf(() => game.run())).toEqual([]);
  expect(await phasesOf(() => game.restart())).toEqual(["ai-ready"]);
  game.dispose();
});

test("timing adds no publications: a timed game publishes the same snapshots as a default game", async () => {
  const plain = new TicTacToe({ mode: "pvp" });
  const timed = new TicTacToe({ mode: "pvp", undo: false, pause: false, timing: true });
  const plainGame = observe(plain);
  const timedGame = observe(timed);
  for (const action of [
    (game: typeof plain) => game.start(),
    (game: typeof plain) => game.playMove(0),
    (game: typeof plain) => game.playMove(0),
    (game: typeof plain) => game.playMove(4),
    (game: typeof plain) => game.restart(),
  ]) {
    expect(await timedGame.phasesOf(() => action(timed))).toEqual(await plainGame.phasesOf(() => action(plain)));
  }
  // The measurement changes only with a move: the refused move and the reads keep its reference.
  await timed.playMove(0);
  const timing = timed.snapshot.timing;
  expect(timing).not.toBeNull();
  await timed.playMove(0);
  expect(timed.snapshot.timing).toBe(timing);
  await timed.playMove(1);
  expect(timed.snapshot.timing).not.toBe(timing);
  for (const game of [plain, timed]) game.dispose();
});

test("phase-only publications keep every array and metadata reference of the snapshot", async () => {
  const game = new TicTacToe({ mode: "singleplayer", ai: { engine: "random", seed: 1 } });
  await game.start();
  await game.playMove(4);
  const turn = game.getSnapshot();
  expect(game.stop()).toMatchObject({ status: "success" });
  const paused = game.getSnapshot();
  expect(paused).not.toBe(turn);
  for (const field of ["board", "legalMoves", "moves", "undoTargets", "variant", "ultimate", "settings", "players", "gameStatus", "timing"] as const) {
    expect(paused[field]).toBe(turn[field]);
  }
  game.dispose();
});

import type { AIInput, AIProvider, GameMove, TicTacToeOptions } from "@/index";

import { expect, test, vi } from "vitest";

import { TicTacToe, VARIANT_IDS, summarizeGame } from "@/index";

import { createProvider } from "./providers.helpers";

const success = { status: "success", value: undefined };

/** Alternating moves on the given cells; O opens. */
const moves = (...cells: number[]): GameMove[] =>
  cells.map((position, index) => ({ player: index % 2 === 0 ? "O" : "X", position }));

/** Records gameplay events by name and published phases. */
function observe(game: Pick<InstanceType<typeof TicTacToe>, "on" | "subscribe" | "getSnapshot">) {
  const events: string[] = [];
  const phases: string[] = [];
  for (const event of ["move", "turn", "ai-thinking", "finished"] as const) game.on(event, () => events.push(event));
  game.subscribe(() => phases.push(game.getSnapshot().phase));
  return { events, phases };
}

test.each(VARIANT_IDS)("a %s game created from its moves continues like the original", async (variant) => {
  const played = new TicTacToe({
    mode: "aivsai", variant, aiPlayers: [{ engine: "random", seed: 5 }, { engine: "random", seed: 6 }],
  });
  await played.run();
  const all = played.getSnapshot().moves;
  const cut = Math.floor(all.length / 2);
  const original = new TicTacToe({ mode: "pvp", variant });
  await original.start();
  for (const { position } of all.slice(0, cut)) await original.playMove(position);
  // A saved game comes back from JSON.
  const saved: GameMove[] = JSON.parse(JSON.stringify(original.snapshot.moves));
  const resumed = new TicTacToe({ mode: "pvp", variant, initialMoves: saved });
  expect(resumed.snapshot).toMatchObject({ phase: "idle", canPlay: false, movesCount: cut });
  expect(await resumed.start()).toEqual(success);
  expect(resumed.snapshot).toEqual(original.snapshot);
  for (const { position } of all.slice(cut)) {
    expect(await resumed.playMove(position)).toEqual(await original.playMove(position));
  }
  expect(resumed.snapshot).toEqual(original.snapshot);
  expect(resumed.snapshot.phase).toBe("finished");
  for (const game of [played, original, resumed]) game.dispose();
});

test("the moves emit nothing, start() announces the player to move, and the caller's list is copied", async () => {
  const initialMoves = moves(4, 0, 8);
  const game = new TicTacToe({ mode: "pvp", initialMoves });
  const { events, phases } = observe(game);
  initialMoves.pop();
  expect(game.snapshot).toMatchObject({ phase: "idle", movesCount: 3, currentPlayer: "X", undoTargets: [0, 1, 2] });
  expect(Object.isFrozen(game.snapshot.moves)).toBe(true);
  expect(await game.playMove(1)).toEqual({ status: "rejected", reason: "not_started" });
  expect([events, phases]).toEqual([[], []]);
  await game.start();
  expect([events, phases]).toEqual([["turn"], ["human-turn"]]);
  game.dispose();
});

test("undo before the start keeps the game idle in every mode", async () => {
  const human = new TicTacToe({ mode: "pvp", initialMoves: moves(4, 0, 8) });
  const { phases } = observe(human);
  expect(human.undo()).toEqual(success);
  expect(human.snapshot).toMatchObject({ phase: "idle", movesCount: 2, canPlay: false });
  expect(human.undoTo(0)).toEqual(success);
  expect(human.snapshot).toMatchObject({ phase: "idle", movesCount: 0, currentPlayer: "O" });
  expect(phases).toEqual(["idle", "idle"]);
  expect(human.undo()).toEqual({ status: "rejected", reason: "no_history" });
  expect(await human.start()).toEqual(success);
  expect(await human.playMove(4)).toEqual(success);
  human.dispose();

  const ai = new TicTacToe({ mode: "aivsai", initialMoves: moves(4, 0) });
  expect(ai.undo()).toEqual(success);
  expect(ai.snapshot).toMatchObject({ phase: "idle", movesCount: 1 });
  expect(await ai.step()).toEqual(success);
  expect(ai.snapshot).toMatchObject({ phase: "ai-ready", movesCount: 2 });
  ai.dispose();
});

test("singleplayer starts with the human's turn or with the pending AI reply, which sees every move", async () => {
  const waiting = createProvider("first");
  const human = new TicTacToe({
    mode: "singleplayer", initialMoves: moves(4, 0), aiProviders: [waiting.provider], ai: { engine: "first", prefer: "first" },
  });
  await human.start();
  expect(human.snapshot).toMatchObject({ phase: "human-turn", movesCount: 2, undoTargets: [0] });
  expect(waiting.inputs).toHaveLength(0);
  human.dispose();

  const replying = createProvider("first");
  const game = new TicTacToe({
    mode: "singleplayer", initialMoves: moves(4, 0, 8), aiProviders: [replying.provider], ai: { engine: "first", prefer: "first" },
  });
  const { events } = observe(game);
  expect(replying.inputs).toHaveLength(0);
  await game.start();
  expect(events).toEqual(["ai-thinking", "move", "turn"]);
  const input: AIInput | undefined = replying.inputs[0];
  expect(input?.moves).toEqual(moves(4, 0, 8));
  expect(input?.lastMove).toEqual({ player: "O", position: 8 });
  expect(game.snapshot).toMatchObject({ phase: "human-turn", movesCount: 4, undoTargets: [0, 2] });
  game.dispose();
});

test("a finished list gives a finished game without events; undo and restart reopen it", async () => {
  const game = new TicTacToe({ mode: "pvp", initialMoves: moves(0, 3, 1, 4, 2) });
  const { events, phases } = observe(game);
  expect(game.snapshot).toMatchObject({ phase: "finished", gameStatus: { winner: "O", reason: "line" }, legalMoves: [] });
  expect(summarizeGame(game.snapshot)).toMatchObject({ winner: "O", movesToWin: 3 });
  expect(await game.start()).toEqual(success);
  expect(game.forfeit("O")).toEqual({ status: "rejected", reason: "game_finished" });
  expect([events, phases]).toEqual([[], []]);
  expect(game.undo()).toEqual(success);
  expect(game.snapshot).toMatchObject({ phase: "human-turn", movesCount: 4 });
  await game.restart();
  expect(game.snapshot).toMatchObject({ phase: "human-turn", movesCount: 0, undoTargets: [] });
  game.dispose();

  const ai = new TicTacToe({ mode: "aivsai", initialMoves: moves(0, 3, 1, 4, 2) });
  expect(await ai.run()).toMatchObject({ status: "success", value: { winner: "O" } });
  expect(await ai.step()).toEqual({ status: "rejected", reason: "game_finished" });
  ai.dispose();
});

test("an invalid list throws before any AI is created", () => {
  const create = vi.fn(() => ({ calculateMove: async () => 0, dispose() {} }));
  const provider: AIProvider<"spy", object> = {
    id: "spy", version: "1.0.0", supportedVariants: ["classic-3x3"], difficulties: [], defaultDifficulty: null,
    validateOptions: () => ({}), create,
  };
  const build = (initialMoves: unknown, options: object = {}) => () => Reflect.construct(TicTacToe, [{
    mode: "singleplayer", aiProviders: [provider], ai: { engine: "spy" }, initialMoves, ...options,
  }]);
  for (const value of [null, "4", {}, [4], [{ player: "O" }], [{ player: "o", position: 1 }]]) {
    expect(build(value)).toThrow(TypeError);
  }
  expect(build([{ player: "X", position: 0 }])).toThrow("Move 0 must be played by O.");
  expect(build(moves(4, 4))).toThrow("Move 1 takes an occupied cell: 4.");
  expect(build(moves(9))).toThrow(RangeError);
  expect(build(moves(0, 3, 1, 4, 2, 5))).toThrow("Move 5 follows the end of the game.");
  expect(build([], { undo: false, pause: false, timing: true })).toThrow("Option initialMoves requires timing: false");
  expect(create).not.toHaveBeenCalled();
});

test("omitted, undefined and empty lists start a new game", () => {
  const listed: TicTacToeOptions[] = [
    { mode: "pvp" }, { mode: "pvp", initialMoves: undefined }, { mode: "pvp", initialMoves: [] },
  ];
  for (const options of listed) {
    const game = new TicTacToe(options);
    expect(game.snapshot).toMatchObject({ phase: "idle", movesCount: 0, canUndo: false });
    game.dispose();
  }
  const timed = new TicTacToe({ mode: "pvp", undo: false, pause: false, timing: true, initialMoves: undefined });
  expect(timed.snapshot.timing).not.toBeNull();
  timed.dispose();
});

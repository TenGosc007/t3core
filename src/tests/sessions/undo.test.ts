import { expect, test, vi } from "vitest";

import { Game } from "@/game/Game";
import { PvPGame } from "@/sessions/PvPGame";

import { deferredStrategy, makeAI, makeSingle, success } from "./lifecycle.helpers";

test("PvP undo restores turn and result, and a new move replaces the future branch", async () => {
  const game = new Game();
  const session = new PvPGame({ game });
  expect(session.undo()).toEqual({ status: "rejected", reason: "no_history" });
  await session.start();
  for (const move of [0, 3, 1, 4, 2]) await session.playMove(move);
  expect(session.snapshot.phase).toBe("finished");
  expect(session.undo()).toEqual(success);
  expect(session.snapshot).toMatchObject({ phase: "human-turn", currentPlayer: "O", movesCount: 4, error: null });
  expect(session.board[2]).toBe(3);
  await session.playMove(8);
  expect(game.movesCount).toBe(5);
  expect(session.undo()).toEqual(success);
  expect(session.board[8]).toBe(9);
  expect(session.board[2]).toBe(3);
});

for (const human of ["O", "X"] as const) {
  test(`singleplayer undo with human ${human} removes a complete decision, preserving an AI opening`, async () => {
    const session = makeSingle(undefined, human);
    await session.start();
    const baseline = session.snapshot;
    const move = baseline.legalMoves[baseline.legalMoves.length - 1];
    if (move === undefined) throw new Error("Missing human move");
    await session.playMove(move);
    expect(session.movesCount).toBe(baseline.movesCount + 2);
    expect(session.undo()).toEqual(success);
    expect(session.board).toEqual(baseline.board);
    expect(session.snapshot).toMatchObject({
      phase: "human-turn", canPlay: true, currentPlayer: human, canUndo: false,
    });
    const state = session.snapshot;
    expect(session.undo()).toEqual({ status: "rejected", reason: "no_history" });
    expect(session.snapshot).toBe(state);
  });
}

test("undo of a terminal human move restores just that decision", async () => {
  const choices = [3, 4];
  const session = makeSingle({ calculateMove: async () => {
    const choice = choices.shift();
    if (choice === undefined) throw new Error("Unexpected AI call");
    return choice;
  } });
  await session.start();
  await session.playMove(0);
  await session.playMove(1);
  const beforeWin = session.snapshot;
  await session.playMove(2);
  expect(session.snapshot.phase).toBe("finished");
  expect(session.undo()).toEqual(success);
  expect(session.board).toEqual(beforeWin.board);
  expect(session.movesCount).toBe(4);
  expect(session.currentPlayer).toBe("O");
});

test("undo after a terminal AI reply removes that reply and its preceding human move", async () => {
  const choices = [0, 1, 2];
  const session = makeSingle({ calculateMove: async () => {
    const choice = choices.shift();
    if (choice === undefined) throw new Error("Unexpected AI call");
    return choice;
  } }, "X");
  await session.start(); // O0
  await session.playMove(3); // X3, O1
  const previous = session.snapshot;
  await session.playMove(4); // X4, O2 wins
  expect(session.snapshot.phase).toBe("finished");
  expect(session.undo()).toEqual(success);
  expect(session.board).toEqual(previous.board);
  expect(session.currentPlayer).toBe("X");
});

test("undo cancels a pending reply immediately and never applies its late move", async () => {
  const slow = deferredStrategy();
  const session = makeSingle(slow.strategy);
  await session.start();
  const pending = session.playMove(0);
  expect(session.undo()).toEqual(success);
  expect(await pending).toEqual({ status: "aborted" });
  const state = session.snapshot;
  expect(state).toMatchObject({ phase: "human-turn", movesCount: 0, canUndo: false });
  slow.resolve(4);
  await Promise.resolve();
  expect(session.snapshot).toBe(state);
});

test("undo during AI opening is a no-history refusal that does not cancel the opening", async () => {
  const slow = deferredStrategy();
  const session = makeSingle(slow.strategy, "X");
  const opening = session.start();
  const thinking = session.snapshot;
  expect(session.snapshot.canUndo).toBe(false);
  expect(session.undo()).toEqual({ status: "rejected", reason: "no_history" });
  expect(session.snapshot).toBe(thinking);
  slow.resolve(4);
  expect(await opening).toEqual(success);
});

test("undo after an AI failure clears the error and permits a new human decision", async () => {
  let calls = 0;
  const session = makeSingle({ calculateMove: async () => {
    if (++calls === 1) throw new Error("Failed");
    return 4;
  } });
  await session.start();
  expect((await session.playMove(0)).status).toBe("error");
  expect(session.undo()).toEqual(success);
  expect(session.snapshot).toMatchObject({ phase: "human-turn", error: null, movesCount: 0 });
  expect(await session.playMove(1)).toEqual(success);
});

for (const mode of ["pvp", "singleplayer", "aivsai"] as const) {
  test(`undo preserves pause in ${mode} without starting AI or emitting move events`, async () => {
    const session = mode === "pvp" ? new PvPGame({ game: new Game() })
      : mode === "singleplayer" ? makeSingle() : makeAI();
    if (session instanceof PvPGame) {
      await session.start();
      await session.playMove(4);
    } else if ("playMove" in session) {
      await session.start();
      await session.playMove(4);
    } else await session.step();
    session.stop();
    const events = vi.fn();
    session.on("move", events);
    session.on("ai-thinking", events);
    session.on("turn", events);
    expect(session.undo()).toEqual(success);
    expect(session.snapshot).toMatchObject({ phase: "paused", canPlay: false, movesCount: 0, error: null });
    expect(events).not.toHaveBeenCalled();
  });
}

test("undo in AI-vs-AI cancels autoplay and waits in ai-ready", async () => {
  const slow = deferredStrategy();
  let calls = 0;
  const session = makeAI({ calculateMove: (board, context) => {
    if (++calls === 1) return Promise.resolve(0);
    return slow.strategy.calculateMove(board, context);
  } });
  // First perform one step, then autoplay the next player with a pending strategy.
  await session.step();
  const continueRun = session.run();
  expect(session.undo()).toEqual(success);
  expect(await continueRun).toEqual({ status: "aborted" });
  expect(session.snapshot).toMatchObject({ phase: "ai-ready", movesCount: 0 });
  expect(calls).toBe(2);
  slow.reject(new Error("Stale"));
  await Promise.resolve();
  expect(session.snapshot).toMatchObject({ phase: "ai-ready", error: null });
});

const scripted = (choices: number[]) => ({
  calculateMove: async () => {
    const choice = choices.shift();
    if (choice === undefined) throw new Error("Unexpected AI call");
    return choice;
  },
});

test("snapshot moves follow applied moves, exclude undone moves and replace the future branch", async () => {
  const session = new PvPGame({ game: new Game() });
  const played: unknown[] = [];
  session.on("move", ({ player, position }) => played.push({ player, position }));
  await session.start();
  for (const move of [4, 0, 8]) await session.playMove(move);
  const state = session.snapshot;
  expect(state.moves).toEqual([
    { player: "O", position: 4 }, { player: "X", position: 0 }, { player: "O", position: 8 },
  ]);
  expect(state.moves).toEqual(played);
  expect(state.moves).toHaveLength(state.movesCount);
  expect(state.moves.every((move) => Object.isFrozen(move))).toBe(true);
  expect(Object.isFrozen(state.moves)).toBe(true);

  session.stop();
  expect(session.snapshot.moves).toBe(state.moves);
  expect(session.snapshot.undoTargets).toBe(state.undoTargets);

  expect(session.undoTo(1)).toEqual(success);
  expect(session.snapshot.moves).toEqual([{ player: "O", position: 4 }]);
  await session.start();
  await session.playMove(2);
  expect(session.snapshot.moves).toEqual([{ player: "O", position: 4 }, { player: "X", position: 2 }]);
  expect(session.undo()).toEqual(success);
  expect(session.snapshot.moves).toEqual([{ player: "O", position: 4 }]);
  await session.restart();
  expect(session.snapshot).toMatchObject({ moves: [], undoTargets: [], canUndo: false });
});

test("undo targets list every earlier ply in PvP and AI-vs-AI", async () => {
  const pvp = new PvPGame({ game: new Game() });
  await pvp.start();
  for (const move of [4, 0, 8]) await pvp.playMove(move);
  expect(pvp.snapshot.undoTargets).toEqual([0, 1, 2]);
  expect(Object.isFrozen(pvp.snapshot.undoTargets)).toBe(true);

  const ai = makeAI();
  await ai.step();
  await ai.step();
  expect(ai.snapshot.undoTargets).toEqual([0, 1]);
});

for (const human of ["O", "X"] as const) {
  test(`singleplayer undo targets with human ${human} are the human-to-move positions`, async () => {
    const session = makeSingle(undefined, human);
    await session.start();
    await session.playMove(session.snapshot.legalMoves[0] ?? -1);
    await session.playMove(session.snapshot.legalMoves[0] ?? -1);
    const { undoTargets, movesCount } = session.snapshot;
    expect(undoTargets).toEqual(human === "O" ? [0, 2] : [1, 3]);
    expect(movesCount).toBe(human === "O" ? 4 : 5);
    expect(session.undo()).toEqual(success);
    expect(session.movesCount).toBe(undoTargets[undoTargets.length - 1]);
    expect(session.snapshot).toMatchObject({ undoTargets: undoTargets.slice(0, -1), canUndo: true });
  });
}

test("undoTo restores a position with one notification and no gameplay events", async () => {
  const session = new PvPGame({ game: new Game() });
  await session.start();
  for (const move of [4, 0, 8, 2]) await session.playMove(move);
  const listener = vi.fn();
  const events = vi.fn();
  session.subscribe(listener);
  for (const event of ["move", "turn", "finished"] as const) session.on(event, events);

  expect(session.undoTo(1)).toEqual(success);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(events).not.toHaveBeenCalled();
  expect(session.snapshot).toMatchObject({
    phase: "human-turn", currentPlayer: "X", movesCount: 1, undoTargets: [0],
    moves: [{ player: "O", position: 4 }],
  });
  expect(session.board[0]).toBe(1);
});

test("undoTo preserves pause and clears an AI error", async () => {
  let calls = 0;
  const session = makeSingle({ calculateMove: async () => {
    if (++calls === 2) throw new Error("Failed");
    return calls === 1 ? 4 : 8;
  } });
  await session.start();
  await session.playMove(0);
  expect((await session.playMove(1)).status).toBe("error");
  expect(session.undoTo(0)).toEqual(success);
  expect(session.snapshot).toMatchObject({ phase: "human-turn", error: null, movesCount: 0 });

  await session.playMove(0);
  session.stop();
  expect(session.undoTo(0)).toEqual(success);
  expect(session.snapshot).toMatchObject({ phase: "paused", movesCount: 0 });
});

test("undoTo refuses unreachable targets without cancelling pending work", async () => {
  const slow = deferredStrategy();
  const session = makeSingle(slow.strategy);
  expect(session.undoTo(1)).toEqual({ status: "rejected", reason: "no_history" });
  await session.start();
  const pending = session.playMove(0);
  const thinking = session.snapshot;
  expect(thinking.undoTargets).toEqual([0]);
  for (const target of [2, -1, 0.5, Number.NaN]) {
    expect(session.undoTo(target)).toEqual({ status: "rejected", reason: "invalid_undo_target" });
  }
  expect(session.snapshot).toBe(thinking);
  slow.resolve(4);
  expect(await pending).toEqual(success);
  expect(session.snapshot).toMatchObject({ phase: "human-turn", movesCount: 2 });
});

test("undoTo of the current position succeeds without changes, cancellation or notifications", async () => {
  const slow = deferredStrategy();
  const session = makeSingle(slow.strategy);
  const notify = vi.fn();
  session.subscribe(notify);
  // No history yet: the current position is still accepted.
  expect(session.undoTo(0)).toEqual(success);
  await session.start();
  const pending = session.playMove(0);
  const thinking = session.snapshot;
  notify.mockClear();
  // During the AI reply the current position is the human move; the reply keeps running.
  expect(session.undoTo(thinking.movesCount)).toEqual(success);
  expect(session.snapshot).toBe(thinking);
  expect(notify).not.toHaveBeenCalled();
  slow.resolve(4);
  expect(await pending).toEqual(success);
  expect(session.snapshot).toMatchObject({ phase: "human-turn", movesCount: 2 });

  session.dispose();
  expect(session.undoTo(session.snapshot.movesCount)).toEqual({ status: "rejected", reason: "disposed" });
});

test("undoTo cancels a pending reply and never applies its late move", async () => {
  const slow = deferredStrategy();
  const session = makeSingle(slow.strategy);
  await session.start();
  const pending = session.playMove(0);
  expect(session.undoTo(0)).toEqual(success);
  expect(await pending).toEqual({ status: "aborted" });
  const state = session.snapshot;
  expect(state).toMatchObject({ phase: "human-turn", movesCount: 0, moves: [] });
  slow.resolve(4);
  await Promise.resolve();
  expect(session.snapshot).toBe(state);
});

test("undoTo called from a move listener supersedes the AI reply", async () => {
  const ai = vi.fn(async () => 4);
  const session = makeSingle({ calculateMove: ai });
  await session.start();
  session.on("move", ({ player }) => {
    if (player === "O") expect(session.undoTo(0)).toEqual(success);
  });
  expect(await session.playMove(0)).toEqual({ status: "aborted" });
  expect(ai).not.toHaveBeenCalled();
  expect(session.snapshot).toMatchObject({ phase: "human-turn", movesCount: 0, moves: [] });
});

test("disposed sessions expose no undo targets and refuse undoTo", async () => {
  const session = makeSingle(scripted([4]));
  await session.start();
  await session.playMove(0);
  session.dispose();
  expect(session.snapshot).toMatchObject({ phase: "disposed", canUndo: false, undoTargets: [] });
  expect(session.snapshot.moves).toHaveLength(2);
  expect(session.undoTo(0)).toEqual({ status: "rejected", reason: "disposed" });
});

import type { GameMove, PlayerSymbol, RemoteInstance } from "@/index";

import { expect, test } from "vitest";

import { Game } from "@/game/Game";
import { isRejectionReason, summarizeGame, TicTacToe, VARIANT_IDS } from "@/index";
import { RemoteGame } from "@/sessions/RemoteGame";

import { success } from "./lifecycle.helpers";

type Message = { readonly position: number; readonly moveNumber: number };

const refused = (reason: string) => ({ status: "rejected", reason });

async function remote(localSymbol: PlayerSymbol, initialMoves: readonly GameMove[] = []) {
  const game = new TicTacToe({ mode: "remote", localSymbol, initialMoves });
  await game.start();
  return game;
}

/** Collects what an application would send: every local move with its number. */
function outbox(game: RemoteInstance): Message[] {
  const sent: Message[] = [];
  game.on("move", ({ player, position }) => {
    if (player === game.snapshot.localSymbol) sent.push({ position, moveNumber: game.movesCount });
  });
  return sent;
}

test("each side plays its own symbol and waits in remote-turn for the other", async () => {
  const game = new TicTacToe({ mode: "remote", localSymbol: "X" });
  const events: unknown[] = [];
  const phases: string[] = [];
  game.on("move", (move) => events.push(move));
  game.on("turn", ({ player }) => events.push(player));
  game.subscribe(() => phases.push(game.getSnapshot().phase));
  expect(game.snapshot).toMatchObject({ mode: "remote", phase: "idle", localSymbol: "X", humanSymbol: null });
  expect(game.snapshot.settings).toEqual({ undo: false, pause: false, timing: false });
  expect(await game.receiveMove(4, 1)).toEqual(refused("not_started"));
  await game.start();
  expect(game.snapshot).toMatchObject({ phase: "remote-turn", canPlay: false, currentPlayer: "O" });
  expect(await game.start()).toEqual(success);
  expect(await game.playMove(0)).toEqual(refused("wrong_turn"));
  expect(await game.receiveMove(4, 1)).toEqual(success);
  expect(game.snapshot).toMatchObject({ phase: "human-turn", canPlay: true, currentPlayer: "X" });
  expect(await game.receiveMove(0, 2)).toEqual(refused("wrong_turn"));
  expect(await game.playMove(0)).toEqual(success);
  expect(game.snapshot.phase).toBe("remote-turn");
  expect(events).toEqual([
    "O", { player: "O", position: 4, removed: null }, "X", { player: "X", position: 0, removed: null }, "O",
  ]);
  // One publication for each change, none for the refusals and the repeated start.
  expect(phases).toEqual(["remote-turn", "human-turn", "remote-turn"]);
  game.dispose();
  expect(await game.receiveMove(8, 3)).toEqual(refused("disposed"));
});

test("receiveMove tells duplicates, conflicts, gaps and malformed messages apart, and changes nothing", async () => {
  const game = await remote("O");
  await game.playMove(4);
  await game.receiveMove(0, 2);
  await game.playMove(8);
  const before = game.snapshot;
  const receive = (...args: unknown[]): unknown => Reflect.apply(game.receiveMove, game, args);
  const cases: [unknown, unknown, string][] = [
    [0, 2, "duplicate_move"],
    // An echo of a local move, as from a server that broadcasts every move.
    [8, 3, "duplicate_move"],
    [1, 2, "move_conflict"], [1, 3, "move_conflict"],
    [1, 5, "move_gap"],
    [1, 0, "invalid_move_number"], [1, -1, "invalid_move_number"], [1, 4.5, "invalid_move_number"],
    [1, NaN, "invalid_move_number"], [1, "4", "invalid_move_number"], [1, undefined, "invalid_move_number"],
    [4, 4, "already_selected"], [9, 4, "invalid_index"], ["1", 4, "invalid_index"], [undefined, 4, "invalid_index"],
  ];
  for (const [index, moveNumber, reason] of cases) {
    expect(await receive(index, moveNumber)).toEqual(refused(reason));
    expect(isRejectionReason(reason)).toBe(true);
  }
  expect(game.snapshot).toBe(before);
  expect(await game.receiveMove(1, 4)).toEqual(success);
  game.dispose();
});

test("ultimate refuses a received move outside the active small board", async () => {
  const game = new TicTacToe({ mode: "remote", localSymbol: "O", variant: "ultimate-9x9" });
  await game.start();
  await game.playMove(40);
  expect(await game.receiveMove(0, 2)).toEqual(refused("wrong_small_board"));
  expect(await game.receiveMove(30, 2)).toEqual(success);
  game.dispose();
});

test("after the last move its duplicate is still a duplicate, and a new move finds a finished game", async () => {
  const game = await remote("X");
  for (const [own, opponent] of [[3, 0], [4, 1], [null, 2]] as const) {
    await game.receiveMove(opponent, game.movesCount + 1);
    if (own !== null) await game.playMove(own);
  }
  expect(game.snapshot).toMatchObject({ phase: "finished", gameStatus: { winner: "O", reason: "line" } });
  expect(await game.receiveMove(2, 5)).toEqual(refused("duplicate_move"));
  expect(await game.receiveMove(8, 6)).toEqual(refused("game_finished"));
  expect(await game.receiveMove(8, 9)).toEqual(refused("game_finished"));
  expect(await game.playMove(8)).toEqual(refused("game_finished"));
  expect(summarizeGame(game.snapshot)).toMatchObject({
    mode: "remote", localSymbol: "X", humanSymbol: null, winner: "O", outcome: "loss",
  });
  game.dispose();
});

test("undo and pause are disabled, and there is no restart", async () => {
  const game = await remote("O");
  await game.playMove(4);
  expect(game.undo()).toEqual(refused("disabled"));
  expect(game.undoTo(0)).toEqual(refused("disabled"));
  expect(game.stop()).toEqual(refused("disabled"));
  expect(game.snapshot).toMatchObject({ canUndo: false, undoTargets: [], phase: "remote-turn" });
  expect("restart" in game).toBe(false);
  game.dispose();
});

test("invalid remote options throw", () => {
  const build = (options: object) => () => Reflect.construct(TicTacToe, [{ mode: "remote", ...options }]);
  for (const options of [{}, { localSymbol: 1 }, { localSymbol: "O", undo: true }, { localSymbol: "O", pause: true },
    { localSymbol: "O", ai: {} }, { localSymbol: "O", humanSymbol: "O" }]) {
    expect(build(options)).toThrow(TypeError);
  }
  expect(build({ localSymbol: "o" })).toThrow("Unsupported local symbol: o. Use O or X.");
  expect(() => Reflect.construct(TicTacToe, [{ mode: "pvp", localSymbol: "O" }])).toThrow("Unsupported game option: localSymbol");
});

test("moves received from an event handler are applied in order after the current events", async () => {
  const game = await remote("X");
  const events: string[] = [];
  const results: Promise<unknown>[] = [];
  game.on("move", ({ position }) => {
    events.push("move " + position);
    // The reply, a duplicate and the opponent's next move arrive while events are delivered.
    if (position === 4) {
      results.push(game.playMove(0), game.receiveMove(4, 1), game.receiveMove(8, 3));
    }
  });
  game.on("turn", ({ player }) => events.push("turn " + player));
  expect(await game.receiveMove(4, 1)).toEqual(success);
  expect(await Promise.all(results)).toEqual([success, refused("duplicate_move"), success]);
  expect(events).toEqual(["move 4", "turn X", "move 0", "turn O", "move 8", "turn X"]);
  game.dispose();
});

test("both sides record a resignation, and either side an agreed draw", async () => {
  const [O, X] = [await remote("O"), await remote("X")];
  await O.playMove(4);
  await X.receiveMove(4, 1);
  for (const side of [O, X]) expect(side.forfeit("O")).toEqual(success);
  expect([O, X].map((side) => summarizeGame(side.snapshot)?.outcome)).toEqual(["loss", "win"]);
  expect(await O.receiveMove(0, 2)).toEqual(refused("game_finished"));
  for (const side of [O, X]) side.dispose();

  const drawn = await remote("X");
  expect(drawn.agreeDraw()).toEqual(success);
  expect(summarizeGame(drawn.snapshot)).toMatchObject({ outcome: "draw", endReason: "agreement" });
  drawn.dispose();
});

test("timing counts both players, and the running turn of the remote one", async () => {
  let time = 0;
  const session = new RemoteGame({
    game: new Game(), localSymbol: "O", settings: { undo: false, pause: false, timing: true }, now: () => time,
  });
  await session.start();
  time = 30;
  await session.playMove(4);
  time = 80;
  expect(session.getTurnElapsedMs()).toBe(50);
  await session.receiveMove(0, 2);
  expect(session.snapshot.timing).toEqual({ gameTimeMs: 80, playerTimeMs: { O: 30, X: 50 } });
  time = 100;
  expect(session.getTurnElapsedMs()).toBe(20);
  session.dispose();
});

/**
 * Plays a whole game between two sides over a channel that repeats and reorders
 * messages. Everything sent so far is delivered again, newest first, until the
 * other side has the move.
 */
test.each(VARIANT_IDS)("two sides of a %s game stay equal over an unreliable channel", async (variant) => {
  const script = new TicTacToe({
    mode: "aivsai", variant, aiPlayers: [{ engine: "random", seed: 11 }, { engine: "random", seed: 12 }],
  });
  await script.run();
  const { moves, board, gameStatus } = script.snapshot;
  const sides = { O: new TicTacToe({ mode: "remote", localSymbol: "O", variant }), X: new TicTacToe({ mode: "remote", localSymbol: "X", variant }) };
  const sent = { O: outbox(sides.O), X: outbox(sides.X) };
  await Promise.all([sides.O.start(), sides.X.start()]);
  for (const { player, position } of moves.slice(0, 60)) {
    const opponent = player === "O" ? "X" : "O";
    expect(await sides[player].playMove(position)).toEqual(success);
    const recent = sent[player].slice(-3).reverse();
    const results = [];
    for (const message of [...recent, ...recent]) {
      results.push(await sides[opponent].receiveMove(message.position, message.moveNumber));
    }
    expect(results.filter(({ status }) => status === "success")).toHaveLength(1);
    expect(results.every((result) => result.status === "success" || (result.status === "rejected" && result.reason === "duplicate_move"))).toBe(true);
    expect(sides[opponent].snapshot.moves).toEqual(sides[player].snapshot.moves);
    expect(sides[opponent].snapshot.board).toEqual(sides[player].snapshot.board);
  }
  if (moves.length <= 60) {
    for (const side of [sides.O, sides.X]) expect(side.snapshot).toMatchObject({ phase: "finished", board, gameStatus });
  }
  for (const game of [script, sides.O, sides.X]) game.dispose();
});

test("a side that missed moves sees the gap and resumes from the opponent's history", async () => {
  const [O, X] = [await remote("O"), await remote("X")];
  await O.playMove(4);
  await X.receiveMove(4, 1);
  await X.playMove(0);
  await O.receiveMove(0, 2);
  await O.playMove(8);
  // X reloads from an old save and has lost its own move.
  X.dispose();
  const stale = await remote("X", O.snapshot.moves.slice(0, 1));
  expect(await stale.receiveMove(8, 3)).toEqual(refused("move_gap"));
  stale.dispose();
  const resumed = await remote("X", JSON.parse(JSON.stringify(O.snapshot.moves)));
  expect(resumed.snapshot).toMatchObject({ phase: "human-turn", movesCount: 3 });
  expect(await resumed.playMove(1)).toEqual(success);
  expect(await O.receiveMove(1, 4)).toEqual(success);
  expect(resumed.snapshot.board).toEqual(O.snapshot.board);
  for (const game of [O, resumed]) game.dispose();
});

import type { AIDifficulty } from "@/ai/difficulty";
import type { BoardField, PlayerSymbol, VariantDescriptor } from "@/game/contracts";
import type { AIConfig, VariantId } from "@/index";

import { expect, test } from "vitest";

import { MCTS_CONFIG } from "@/ai/engines/mcts/config";
import { MCTSStrategy } from "@/ai/engines/mcts/MCTSStrategy";
import { MoveStrategyError } from "@/ai/types";
import { TicTacToe, VARIANT_IDS } from "@/index";
import { classic3x3Strategy } from "@/strategies/variants/classic3x3";
import { fiveInRow7x7Strategy, gomoku15x15Strategy } from "@/strategies/variants/nInRow";

/** Builds a frozen board from rows of `O`, `X` and `.` for an empty cell. */
function board(...rows: string[]): readonly BoardField[] {
  return Object.freeze([...rows.join("")].map((cell, index) => cell === "." ? index + 1 : cell === "O" ? "O" : "X"));
}

function move(
  options: ConstructorParameters<typeof MCTSStrategy>[0], fields: readonly BoardField[],
  aiSymbol: PlayerSymbol, variant: VariantDescriptor, signal?: AbortSignal,
) {
  return new MCTSStrategy(options).calculateMove(fields, {
    aiSymbol, opponentSymbol: aiSymbol === "O" ? "X" : "O", gameStatus: { status: "running" }, variant,
  }, signal === undefined ? undefined : { signal });
}

test("every level completes its own line, and hybrid levels block the opponent's", async () => {
  // O to move: O wins at 22 or 27; X needs 22 to complete column 1.
  const race = board(".X.....", ".X.....", ".X.....", "..OOOO.", ".X.....", ".......", ".......");
  // O to move without a win of its own; X completes column 1 at 22.
  const threat = board(".X.....", ".X.....", ".X.....", "..O.O..", ".X.....", ".......", "O....O.");
  const levels: readonly AIDifficulty[] = ["easy", "normal", "hard", "expert"];
  for (const difficulty of levels) {
    for (let seed = 0; seed < 5; seed++) {
      expect([22, 27]).toContain(await move({ difficulty, seed }, race, "O", fiveInRow7x7Strategy.descriptor));
      if (difficulty === "hard" || difficulty === "expert") {
        expect(await move({ difficulty, seed }, threat, "O", fiveInRow7x7Strategy.descriptor)).toBe(22);
      }
    }
  }
});

test("expert blocks an immediate loss on 3x3", async () => {
  // X to move; O threatens the top row at 2.
  const fields = board("OO.", ".X.", "...");
  for (let seed = 0; seed < 10; seed++) {
    expect(await move({ difficulty: "expert", seed }, fields, "X", classic3x3Strategy.descriptor)).toBe(2);
  }
});

test("a seed reproduces the moves of a whole game", async () => {
  const play = async () => {
    const players: readonly [AIConfig, AIConfig] = [
      { engine: "mcts", difficulty: "hard", seed: 7 }, { engine: "mcts", difficulty: "normal", seed: 8 },
    ];
    const game = new TicTacToe({ mode: "aivsai", variant: "five-in-row-7x7", aiPlayers: players });
    await game.run();
    const moves = game.snapshot.moves;
    game.dispose();
    return moves;
  };
  expect(await play()).toEqual(await play());
}, 20_000);

test("a long calculation yields, so timers run before it resolves", async () => {
  let fired = false;
  setTimeout(() => { fired = true; }, 0);
  const fields = board(
    "...............", "...............", "...............", "...............", "...............",
    "...............", "......X........", ".......O.......", "........X......", "......O........",
    "...............", "...............", "...............", "...............", "...............",
  );
  const custom = { iterations: 3000, exploration: 1.4 };
  await move({ difficulty: "custom", custom, seed: 1 }, fields, "O", gomoku15x15Strategy.descriptor);
  expect(fired).toBe(true);
}, 20_000);

test("an aborted request rejects instead of returning a move", async () => {
  const controller = new AbortController();
  const fields = board(".......", ".......", ".......", "...O...", "...X...", ".......", ".......");
  const custom = { iterations: 20_000, exploration: 1.4 };
  const pending = move({ difficulty: "custom", custom, seed: 1 }, fields, "O", fiveInRow7x7Strategy.descriptor, controller.signal);
  setTimeout(() => controller.abort(), 0);
  await expect(pending).rejects.toThrow("aborted");
  controller.abort();
  await expect(move({ difficulty: "easy" }, fields, "O", fiveInRow7x7Strategy.descriptor, controller.signal))
    .rejects.toThrow("aborted");
}, 20_000);

test("stop during an MCTS reply pauses the game without applying the move", async () => {
  const game = new TicTacToe({
    mode: "singleplayer", variant: "gomoku-15x15",
    ai: { engine: "mcts", difficulty: "custom", custom: { iterations: 20_000 }, seed: 1 },
  });
  await game.start();
  const pending = game.playMove(112);
  expect(game.snapshot.phase).toBe("ai-thinking");
  expect(game.stop()).toEqual({ status: "success", value: undefined });
  expect(await pending).toEqual({ status: "aborted" });
  expect(game.snapshot).toMatchObject({ phase: "paused", movesCount: 1 });
  game.dispose();
}, 20_000);

test("a full board, a missing variant or a mismatched board is refused", async () => {
  const full = board("OXO", "OXX", "XOO");
  await expect(move({}, full, "O", classic3x3Strategy.descriptor)).rejects.toBeInstanceOf(MoveStrategyError);
  const empty = board("...", "...", "...");
  await expect(move({}, empty, "O", fiveInRow7x7Strategy.descriptor)).rejects.toThrow(RangeError);
  await expect(new MCTSStrategy().calculateMove(empty, {
    aiSymbol: "O", opponentSymbol: "X", gameStatus: { status: "running" },
  })).rejects.toThrow(RangeError);
});

// Each game is a test of its own, because on ultimate-9x9 one takes several
// seconds on a slow machine. That variant gets one game per symbol.
const expertGames = VARIANT_IDS.flatMap((variant: VariantId) =>
  (variant === "ultimate-9x9" ? [0, 1] : [0, 1, 2, 3]).map((seed) => ({ variant, seed })));

test.each(expertGames)("expert does not lose to a random player on $variant, seed $seed", async ({ variant, seed }) => {
  const expert: AIConfig = { engine: "mcts", difficulty: "expert", seed };
  const random: AIConfig = { engine: "random", seed: seed + 100 };
  const expertIsO = seed % 2 === 0;
  const game = new TicTacToe({ mode: "aivsai", variant, aiPlayers: expertIsO ? [expert, random] : [random, expert] });
  const result = await game.run();
  game.dispose();
  if (result.status !== "success") throw new Error("Expected a finished game");
  if (result.value.status === "win") expect(result.value.winner).toBe(expertIsO ? "O" : "X");
}, 30_000);

test("presets add simulations with each level and switch to hybrid playouts from hard", () => {
  for (const presets of Object.values(MCTS_CONFIG)) {
    expect(presets.normal.iterations).toBeGreaterThan(presets.easy.iterations);
    expect(presets.hard.iterations).toBeGreaterThan(presets.normal.iterations);
    expect(presets.expert.iterations).toBeGreaterThan(presets.hard.iterations);
    expect([presets.easy, presets.normal, presets.hard, presets.expert].map((level) => level.smartPlayouts))
      .toEqual([false, false, true, true]);
  }
});

test("the facade publishes MCTS custom ranges and validates them", () => {
  const mcts = TicTacToe.getCapabilities({ variant: "gomoku-15x15" }).aiEngines.find(({ id }) => id === "mcts");
  expect(mcts?.customParameters).toEqual({
    iterations: { type: "integer", min: 10, max: 20_000, default: MCTS_CONFIG["gomoku-15x15"].normal.iterations },
    exploration: { type: "number", min: 0, max: 4, default: 1.4 },
  });
  const build = (custom: unknown) => () => Reflect.construct(TicTacToe, [{
    mode: "singleplayer", ai: { engine: "mcts", difficulty: "custom", custom },
  }]).dispose();
  expect(build({})).not.toThrow();
  expect(build({ iterations: 20_001 })).toThrow(RangeError);
  expect(build({ maxDepth: 3 })).toThrow(TypeError);
  expect(() => Reflect.construct(TicTacToe, [{
    mode: "singleplayer", ai: { engine: "mcts", custom: { iterations: 100 } },
  }])).toThrow("requires difficulty: custom");
});

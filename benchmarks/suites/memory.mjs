// Memory an application keeps for its games, and leaks: disposed games,
// removed subscriptions and event handlers must become garbage. Runs with
// --expose-gc. Leak scenarios report how many of their objects are still
// reachable; their budget is zero.
import { playRandomPvp } from "../lib/games.mjs";
import { createRandom } from "../lib/harness.mjs";
import { countRetained, retainedBytes } from "../lib/memory.mjs";

/** Repeats an asynchronous measurement and returns its samples. */
async function repeat(count, measure) {
  const samples = [];
  for (let i = 0; i < count; i++) samples.push(await measure());
  return samples;
}

/** Built-in engines of a variant, at their default difficulty. */
function builtInEngines(TicTacToe, variant) {
  return TicTacToe.getCapabilities({ variant }).aiEngines
    .map((engine) => engine.id)
    .filter((id) => ["alphabeta", "mcts", "random"].includes(id));
}

/** Scenarios for the t3core module `t3core`. */
export function createMemoryScenarios(t3core) {
  const { gc } = globalThis;
  if (typeof gc !== "function") throw new Error("The memory suite needs node --expose-gc");
  const { TicTacToe, VARIANT_IDS } = t3core;
  const classic = VARIANT_IDS[0];
  const largest = VARIANT_IDS[VARIANT_IDS.length - 1];

  const startedPvp = async (variant) => {
    const game = new TicTacToe({ mode: "pvp", variant });
    await game.start();
    return game;
  };
  const finishedPvp = async (variant, seed) => {
    const game = await startedPvp(variant);
    await playRandomPvp(game, createRandom(seed));
    return game;
  };

  const scenarios = [];
  for (const variant of VARIANT_IDS) {
    scenarios.push(
      {
        id: `memory:started-pvp:${variant}`,
        label: `Heap per started PvP game, ${variant}`,
        unit: "bytes",
        run: () => repeat(5, () => retainedBytes(gc, () => startedPvp(variant), 50)),
      },
      {
        id: `memory:finished-pvp:${variant}`,
        label: `Heap per finished PvP game with its history, ${variant}`,
        unit: "bytes",
        run: () => repeat(5, () => retainedBytes(gc, (i) => finishedPvp(variant, i + 1), 10)),
      },
    );
  }

  scenarios.push({
    id: `leak:disposed-pvp:${largest}`,
    label: `Disposed PvP games still reachable, ${largest}`,
    unit: "count",
    run: async () => [await countRetained(gc, async (i) => {
      const game = await finishedPvp(largest, i + 1);
      game.dispose();
      return game;
    })],
  });
  for (const engine of builtInEngines(TicTacToe, classic)) {
    scenarios.push(
      {
        id: `leak:disposed-singleplayer:${engine}`,
        label: `Disposed singleplayer games still reachable, ${engine}, ${classic}`,
        unit: "count",
        run: async () => [await countRetained(gc, async (i) => {
          const game = new TicTacToe({ mode: "singleplayer", ai: { engine, seed: i + 1 } });
          await game.start();
          await game.playMove(4);
          game.dispose();
          return game;
        })],
      },
      {
        id: `leak:disposed-while-thinking:${engine}`,
        label: `Games disposed during an AI calculation still reachable, ${engine}, ${classic}`,
        unit: "count",
        run: async () => [await countRetained(gc, async (i) => {
          const game = new TicTacToe({ mode: "singleplayer", ai: { engine, seed: i + 1 } });
          await game.start();
          const pending = game.playMove(4);
          game.dispose();
          await pending;
          return game;
        })],
      },
    );
  }

  scenarios.push(
    {
      id: "leak:unsubscribed",
      label: "Unsubscribed callbacks still reachable from a live game",
      unit: "count",
      run: async () => {
        const game = await startedPvp(classic);
        const retained = await countRetained(gc, async () => {
          const callback = () => game.getSnapshot();
          const unsubscribe = game.subscribe(callback);
          unsubscribe();
          return callback;
        });
        await game.playMove(0);
        game.dispose();
        return [retained];
      },
    },
    {
      id: "leak:removed-handlers",
      label: "Event handlers removed with off() still reachable from a live game",
      unit: "count",
      run: async () => {
        const game = await startedPvp(classic);
        const retained = await countRetained(gc, async () => {
          const handler = () => {};
          game.on("move", handler);
          game.off("move", handler);
          return handler;
        });
        await game.playMove(0);
        game.dispose();
        return [retained];
      },
    },
  );
  return scenarios;
}

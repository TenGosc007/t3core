// What t3core costs an application at runtime: loading the module, creating
// games, playing moves, reading snapshots and keeping the event loop free.
// Only public API is used; variants and engines are read from the measured
// version, so older versions run the scenarios they support.
import { spawnSync } from "node:child_process";
import process from "node:process";

import { createRandom, measureBlocking, sampleSync, time } from "../lib/harness.mjs";

const SUBSCRIBERS = 10;

/** Plays one PvP game with seeded random legal moves and times every move. */
async function playPvpGame(TicTacToe, variant, random, subscribers) {
  const durations = [];
  const game = new TicTacToe({ mode: "pvp", variant });
  for (let i = 0; i < subscribers; i++) game.subscribe(() => game.getSnapshot());
  await game.start();
  let snapshot = game.getSnapshot();
  while (snapshot.phase === "human-turn") {
    const moves = snapshot.legalMoves;
    const move = moves[Math.floor(random() * moves.length)];
    durations.push(await time(() => game.playMove(move)));
    snapshot = game.getSnapshot();
  }
  game.dispose();
  return durations;
}

/** Times PvP moves over several games, after one unmeasured warm-up game. */
async function samplePvpMoves(TicTacToe, variant, { subscribers = 0, minMoves = 500, minGames = 3 } = {}) {
  const random = createRandom(1);
  await playPvpGame(TicTacToe, variant, random, subscribers);
  const samples = [];
  for (let games = 0; games < minGames || samples.length < minMoves; games++) {
    samples.push(...await playPvpGame(TicTacToe, variant, random, subscribers));
  }
  return samples;
}

/** Longest event-loop block while the AI answers the human's first move. */
async function sampleAIBlocking(TicTacToe, variant, ai, count = 5) {
  const samples = [];
  for (let i = 0; i < count; i++) {
    const game = new TicTacToe({ mode: "singleplayer", variant, ai: { ...ai, seed: i + 1 } });
    await game.start();
    const center = Math.floor(game.getSnapshot().board.length / 2);
    const { longest } = await measureBlocking(() => game.playMove(center));
    if (game.getSnapshot().phase !== "human-turn") throw new Error(`AI ${ai.engine} did not answer`);
    samples.push(longest);
    game.dispose();
  }
  return samples;
}

/** Built-in engines of a variant with the difficulties to measure. */
function builtInEngines(TicTacToe, variant) {
  const engines = [];
  for (const engine of TicTacToe.getCapabilities({ variant }).aiEngines) {
    if (!["alphabeta", "mcts", "random"].includes(engine.id)) continue;
    const levels = engine.difficulties.length === 0
      ? [null]
      : ["normal", "expert"].filter((level) => engine.difficulties.includes(level));
    for (const difficulty of levels) engines.push({ engine: engine.id, difficulty });
  }
  return engines;
}

/** Scenarios for the t3core module `t3core` loaded from `entryUrl`. */
export function createScenarios(t3core, { entryUrl }) {
  const { TicTacToe, VARIANT_IDS } = t3core;
  const largest = VARIANT_IDS[VARIANT_IDS.length - 1];
  const scenarios = [
    {
      id: "import",
      label: "Import the module in a fresh process",
      run: () => {
        const code = `const started = performance.now(); await import(${JSON.stringify(entryUrl)}); ` +
          "process.stdout.write(String(performance.now() - started));";
        return Array.from({ length: 15 }, () => {
          const result = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" });
          if (result.status !== 0) throw new Error(result.stderr);
          return Number(result.stdout);
        });
      },
    },
    {
      id: "get-variants",
      label: "TicTacToe.getVariants()",
      run: () => sampleSync(() => TicTacToe.getVariants()),
    },
    {
      id: "create:singleplayer:classic-3x3",
      label: "Create and dispose a singleplayer game, classic-3x3",
      run: () => sampleSync(() => new TicTacToe({ mode: "singleplayer" }).dispose()),
    },
    {
      id: `get-snapshot:${largest}`,
      label: `getSnapshot() during a game, ${largest}`,
      run: async () => {
        const game = new TicTacToe({ mode: "pvp", variant: largest });
        await game.start();
        await game.playMove(0);
        const samples = sampleSync(() => game.getSnapshot());
        game.dispose();
        return samples;
      },
    },
  ];

  for (const variant of VARIANT_IDS) {
    scenarios.push(
      {
        id: `get-capabilities:${variant}`,
        label: `TicTacToe.getCapabilities(), ${variant}`,
        run: () => sampleSync(() => TicTacToe.getCapabilities({ variant })),
      },
      {
        id: `create:pvp:${variant}`,
        label: `Create and dispose a PvP game, ${variant}`,
        run: () => sampleSync(() => new TicTacToe({ mode: "pvp", variant }).dispose()),
      },
      {
        id: `pvp-move:${variant}`,
        label: `playMove() in PvP, ${variant}`,
        run: () => samplePvpMoves(TicTacToe, variant),
      },
      {
        id: `pvp-move-subscribed:${variant}`,
        label: `playMove() in PvP with ${SUBSCRIBERS} subscribers, ${variant}`,
        run: () => samplePvpMoves(TicTacToe, variant, { subscribers: SUBSCRIBERS }),
      },
    );
    for (const { engine, difficulty } of builtInEngines(TicTacToe, variant)) {
      const level = difficulty ? `:${difficulty}` : "";
      scenarios.push({
        id: `ai-block:${engine}${level}:${variant}`,
        label: `Longest event-loop block during an AI reply, ${engine}${difficulty ? ` ${difficulty}` : ""}, ${variant}`,
        run: () => sampleAIBlocking(TicTacToe, variant, difficulty ? { engine, difficulty } : { engine }),
      });
    }
  }
  return scenarios;
}

// What t3core costs an application at runtime: loading the module, creating
// games, playing moves, reading snapshots and keeping the event loop free.
// Only public API is used; variants and engines are read from the measured
// version, so older versions run the scenarios they support.
import { spawnSync } from "node:child_process";
import process from "node:process";

import { aiConfig, builtInEngines } from "../lib/engines.mjs";
import { playRandomPvp } from "../lib/games.mjs";
import { createRandom, measureBlocking, sampleSync, time } from "../lib/harness.mjs";

const SUBSCRIBERS = 10;
// V8 optimizes code on a background thread, and what it has seen by then
// differs between processes. Creating a game with an AI player can then take one
// of two times, about 30% apart, for identical code. Optimizing on the main
// thread removes most of that variation, once the warm-up has finished it. PvP
// games are repeatable without it, and vary more with it.
const AI_GAME_NODE_OPTIONS = ["--no-concurrent-recompilation"];
const AI_GAME_WARMUP_MS = 200;

/** Plays one PvP game with seeded random legal moves and times every move. */
async function playPvpGame(TicTacToe, variant, random, subscribers) {
  const durations = [];
  const game = new TicTacToe({ mode: "pvp", variant });
  for (let i = 0; i < subscribers; i++) game.subscribe(() => game.getSnapshot());
  await game.start();
  await playRandomPvp(game, random, async (move) => {
    durations.push(await time(() => game.playMove(move)));
  });
  game.dispose();
  return durations;
}

/** The moves of one game a scenario keeps: all, or its first or last quarter. */
const PARTS = {
  all: (durations) => durations,
  opening: (durations) => durations.slice(0, Math.ceil(durations.length / 4)),
  endgame: (durations) => durations.slice(-Math.ceil(durations.length / 4)),
};

/**
 * Times PvP moves over several games, after one unmeasured warm-up game.
 * `part` keeps every move, or only the opening or the endgame quarter of each
 * game, where more cells are occupied and status checks have more to do.
 */
async function samplePvpMoves(TicTacToe, variant, { subscribers = 0, part = "all", minMoves = 500, minGames = 3 } = {}) {
  const random = createRandom(1);
  await playPvpGame(TicTacToe, variant, random, subscribers);
  const samples = [];
  for (let games = 0; games < minGames || samples.length < minMoves; games++) {
    samples.push(...PARTS[part](await playPvpGame(TicTacToe, variant, random, subscribers)));
  }
  return samples;
}

/** Longest event-loop block while the AI answers the human's first move. */
async function sampleAIBlocking(TicTacToe, variant, engine, difficulty, count = 5) {
  const samples = [];
  for (let i = 0; i < count; i++) {
    const game = new TicTacToe({ mode: "singleplayer", variant, ai: aiConfig(engine, difficulty, i + 1) });
    await game.start();
    const center = Math.floor(game.getSnapshot().board.length / 2);
    const { longest } = await measureBlocking(() => game.playMove(center));
    if (game.getSnapshot().phase !== "human-turn") throw new Error(`AI ${engine.id} did not answer`);
    samples.push(longest);
    game.dispose();
  }
  return samples;
}

/**
 * Engines of a variant with the difficulties to measure: normal and expert,
 * or the default difficulty of an engine without those levels.
 */
function engineLevels(TicTacToe, variant) {
  const levels = [];
  for (const engine of builtInEngines(TicTacToe, variant)) {
    let difficulties = ["normal", "expert"].filter((level) => engine.difficulties.includes(level));
    if (difficulties.length === 0) difficulties = [engine.defaultDifficulty];
    for (const difficulty of difficulties) levels.push({ engine, difficulty });
  }
  return levels;
}

/** Samples creating and disposing a game with an AI player; needs AI_GAME_NODE_OPTIONS. */
function sampleCreateAIGame(TicTacToe, mode, variant) {
  return sampleSync(() => new TicTacToe({ mode, variant }).dispose(), { warmupMs: AI_GAME_WARMUP_MS });
}

/** Scenarios for the t3core module `t3core` loaded from `entryUrl`. */
export function createLibraryScenarios(t3core, { entryUrl }) {
  const { TicTacToe, VARIANT_IDS } = t3core;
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
      id: "get-snapshot:classic-3x3",
      label: "getSnapshot() during a game, classic-3x3",
      run: async () => {
        const game = new TicTacToe({ mode: "pvp" });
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
        id: `create:singleplayer:${variant}`,
        label: `Create and dispose a singleplayer game, ${variant}`,
        nodeOptions: AI_GAME_NODE_OPTIONS,
        run: () => sampleCreateAIGame(TicTacToe, "singleplayer", variant),
      },
      {
        id: `create:aivsai:${variant}`,
        label: `Create and dispose an AI-vs-AI game, ${variant}`,
        nodeOptions: AI_GAME_NODE_OPTIONS,
        run: () => sampleCreateAIGame(TicTacToe, "aivsai", variant),
      },
      {
        id: `pvp-move:${variant}`,
        label: `playMove() in PvP, ${variant}`,
        run: () => samplePvpMoves(TicTacToe, variant),
      },
      {
        id: `pvp-move-opening:${variant}`,
        label: `playMove() in PvP, first quarter of each game, ${variant}`,
        run: () => samplePvpMoves(TicTacToe, variant, { part: "opening", minMoves: 200 }),
      },
      {
        id: `pvp-move-endgame:${variant}`,
        label: `playMove() in PvP, last quarter of each game, ${variant}`,
        run: () => samplePvpMoves(TicTacToe, variant, { part: "endgame", minMoves: 200 }),
      },
      {
        id: `pvp-move-one-subscriber:${variant}`,
        label: `playMove() in PvP with 1 subscriber, ${variant}`,
        run: () => samplePvpMoves(TicTacToe, variant, { subscribers: 1 }),
      },
      {
        id: `pvp-move-subscribed:${variant}`,
        label: `playMove() in PvP with ${SUBSCRIBERS} subscribers, ${variant}`,
        run: () => samplePvpMoves(TicTacToe, variant, { subscribers: SUBSCRIBERS }),
      },
    );
    for (const { engine, difficulty } of engineLevels(TicTacToe, variant)) {
      const level = difficulty ? `:${difficulty}` : "";
      scenarios.push({
        id: `ai-block:${engine.id}${level}:${variant}`,
        label: `Longest event-loop block during an AI reply, ${engine.id}${difficulty ? ` ${difficulty}` : ""}, ${variant}`,
        run: () => sampleAIBlocking(TicTacToe, variant, engine, difficulty),
      });
    }
  }
  return scenarios;
}

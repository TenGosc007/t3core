// Compares the engines of t3core/rust with the TypeScript engines that use the
// same algorithm: single replies in three positions, whole AI-vs-AI games and
// a cold start. Pairs come from getCapabilities(), so a variant joins the
// comparison when a Rust engine supports it. Both engines of a pair get the
// same positions, seeds and number of samples: with equal seeds they draw the
// same random numbers, so their mistakes fall on the same samples.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { aiConfig } from "../lib/engines.mjs";
import { centralMove } from "../lib/games.mjs";
import { time } from "../lib/harness.mjs";

// Samples per scenario. Warm-up runs come first, so both engines run optimized
// code. A deep search on the larger boards takes up to half a second, so they
// get fewer samples; the number never depends on the engine.
const SMALL_BOARD = { warmup: 50, replies: 100, gameWarmup: 5, games: 30, coldStarts: 15 };
const LARGE_BOARD = { warmup: 5, replies: 15, gameWarmup: 1, games: 4, coldStarts: 5 };

/** Pairs of a TypeScript and a Rust engine with the same algorithm on a variant. */
function enginePairs(TicTacToe, variant, rustEngines) {
  const { aiEngines } = TicTacToe.getCapabilities({ variant, aiProviders: rustEngines });
  return aiEngines
    .filter(({ implementation }) => implementation === "rust")
    .map((rust) => ({
      rust,
      typescript: aiEngines.find(({ algorithm, implementation }) =>
        algorithm === rust.algorithm && implementation === "typescript"),
    }))
    .filter(({ typescript }) => typescript !== undefined);
}

/** Runs `measure(index)` for the warm-up and the samples; returns only the samples. */
async function sampleWarm(measure, count, warmup) {
  const samples = [];
  for (let index = 0; index < warmup + count; index++) {
    const duration = await measure(index);
    if (index >= warmup) samples.push(duration);
  }
  return samples;
}

/** Times the first move of an AI that opens the game on an empty board. */
function sampleOpeningMove(TicTacToe, options, configure, counts) {
  return sampleWarm(async (index) => {
    const game = new TicTacToe({ ...options, mode: "singleplayer", humanSymbol: "X", ai: configure(index + 1) });
    try {
      const duration = await time(() => game.start());
      if (game.getSnapshot().movesCount !== 1) throw new Error("The AI did not open the game");
      return duration;
    } finally {
      game.dispose();
    }
  }, counts.replies, counts.warmup);
}

/**
 * Times the reply to the human's next move after `prefix` human moves; undo()
 * restores the position. Returns no samples when the game ends before that.
 */
async function sampleReply(TicTacToe, options, configure, counts, prefix) {
  const game = new TicTacToe({ ...options, mode: "singleplayer", ai: configure(1) });
  try {
    await game.start();
    for (let i = 0; i < prefix; i++) {
      if (game.getSnapshot().phase !== "human-turn") return [];
      await game.playMove(centralMove(game.getSnapshot()));
    }
    const snapshot = game.getSnapshot();
    if (snapshot.phase !== "human-turn") return [];
    const move = centralMove(snapshot);
    return await sampleWarm(async () => {
      const duration = await time(() => game.playMove(move));
      const answered = game.getSnapshot().movesCount === snapshot.movesCount + 2;
      if (!answered || game.undo().status !== "success") throw new Error("The AI did not answer the move");
      return duration;
    }, counts.replies, counts.warmup);
  } finally {
    game.dispose();
  }
}

/** Times whole games of an engine against itself, each with new seeds. */
function sampleGames(TicTacToe, options, configure, counts) {
  return sampleWarm(async (index) => {
    const aiPlayers = [configure(index * 2 + 1), configure(index * 2 + 2)];
    const game = new TicTacToe({ ...options, mode: "aivsai", aiPlayers });
    try {
      return await time(async () => {
        const result = await game.run();
        if (result.status !== "success") throw new Error(`AI-vs-AI run ended with ${result.status}`);
      });
    } finally {
      game.dispose();
    }
  }, counts.games, counts.gameWarmup);
}

/**
 * Times a fresh process from importing t3core to the first AI move. A Rust
 * engine also imports its entry and compiles the WebAssembly module.
 */
function sampleColdStart(entryUrl, rustUrl, variant, ai, count) {
  const providers = rustUrl ? `(await import(${JSON.stringify(rustUrl)})).rustEngines` : "[]";
  const options = JSON.stringify({ mode: "singleplayer", humanSymbol: "X", variant, ai });
  const code = `const started = performance.now();
    const { TicTacToe } = await import(${JSON.stringify(entryUrl)});
    const game = new TicTacToe({ ...${options}, aiProviders: ${providers} });
    await game.start();
    const duration = performance.now() - started;
    if (game.getSnapshot().movesCount !== 1) throw new Error("The AI did not open the game");
    process.stdout.write(String(duration));`;
  return Array.from({ length: count }, () => {
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" });
    if (result.status !== 0) throw new Error(result.stderr);
    return Number(result.stdout);
  });
}

/** Scenarios for the t3core module `t3core`; none for versions without t3core/rust. */
export async function createEngineScenarios({ TicTacToe, VARIANT_IDS }, { entryUrl }) {
  const rustUrl = new URL("rust.mjs", entryUrl).href;
  if (!existsSync(fileURLToPath(rustUrl))) return [];
  const { rustEngines } = await import(rustUrl);

  const scenarios = [];
  for (const variant of VARIANT_IDS) {
    const [prefix, counts] = variant === "classic-3x3" ? [2, SMALL_BOARD] : [4, LARGE_BOARD];
    for (const pair of enginePairs(TicTacToe, variant, rustEngines)) {
      /** Adds one scenario per engine; the shared group puts them in one row. */
      const compare = (name, label, run) => {
        for (const implementation of ["typescript", "rust"]) {
          const engine = pair[implementation];
          const group = `${name}:${pair.typescript.id}:${variant}`;
          scenarios.push({
            id: `engine-${group}:${implementation}`,
            label: `${label}, ${engine.id}, ${variant}`,
            comparison: { group, label: `${label}, ${pair.typescript.id}, ${variant}`, implementation },
            run: () => run(engine, { variant, aiProviders: implementation === "rust" ? rustEngines : [] }),
          });
        }
      };

      for (const difficulty of pair.rust.difficulties) {
        const configure = (engine) => (seed) => aiConfig(engine, difficulty, seed);
        compare(`first-move:${difficulty}`, `First move on an empty board, ${difficulty}`,
          (engine, options) => sampleOpeningMove(TicTacToe, options, configure(engine), counts));
        compare(`reply:${difficulty}`, `Reply to the first move, ${difficulty}`,
          (engine, options) => sampleReply(TicTacToe, options, configure(engine), counts, 0));
        compare(`middle:${difficulty}`, `Reply after ${prefix} moves each, ${difficulty}`,
          (engine, options) => sampleReply(TicTacToe, options, configure(engine), counts, prefix));
        compare(`game:${difficulty}`, `Whole AI-vs-AI game, ${difficulty}`,
          (engine, options) => sampleGames(TicTacToe, options, configure(engine), counts));
        compare(`cold-start:${difficulty}`, `Cold start: import and first move, ${difficulty}`,
          (engine) => sampleColdStart(
            entryUrl, engine === pair.rust ? rustUrl : null, variant, aiConfig(engine, difficulty, 1), counts.coldStarts,
          ));
      }
    }
  }
  return scenarios;
}

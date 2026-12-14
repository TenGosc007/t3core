// How long the built-in AI engines take to answer, on every board and
// difficulty: in an opening and a middle-game position, over whole AI-vs-AI
// games, and for MCTS with a growing number of simulations. Positions come
// from seeded engines and a fixed rule for human moves, so every version
// with the same engine plays the same positions.
import { performance } from "node:perf_hooks";

import { aiConfig, builtInEngines } from "../lib/engines.mjs";
import { time } from "../lib/harness.mjs";

// Samples per scenario: at least MIN, then until TARGET_MS has passed or MAX.
const MIN_SAMPLES = 5;
const MAX_SAMPLES = 30;
const TARGET_MS = 2000;

/** The legal move closest to the board center; ties go to the lowest index. */
function centralMove(snapshot) {
  const { rows, columns } = snapshot.variant;
  const distance = (index) =>
    Math.abs(Math.floor(index / columns) - (rows - 1) / 2) + Math.abs((index % columns) - (columns - 1) / 2);
  return snapshot.legalMoves.reduce((best, move) => (distance(move) < distance(best) ? move : best));
}

/** Repeats a measurement until enough samples or time are collected. */
async function sampleAdaptively(measure, { min = MIN_SAMPLES, max = MAX_SAMPLES, targetMs = TARGET_MS } = {}) {
  const samples = [];
  const started = performance.now();
  while (samples.length < min || (samples.length < max && performance.now() - started < targetMs)) {
    samples.push(await measure(samples.length));
  }
  return samples;
}

/**
 * Times the AI's answer to the human's next move after `prefix` human moves.
 * After each sample, undo() restores the position, so the AI answers the same
 * move again. Returns no samples when the game ends before the measurement.
 */
async function sampleReply(TicTacToe, variant, ai, prefix) {
  const game = new TicTacToe({ mode: "singleplayer", variant, ai });
  try {
    await game.start();
    for (let i = 0; i < prefix; i++) {
      if (game.getSnapshot().phase !== "human-turn") return [];
      await game.playMove(centralMove(game.getSnapshot()));
    }
    const snapshot = game.getSnapshot();
    if (snapshot.phase !== "human-turn") return [];
    const move = centralMove(snapshot);
    return await sampleAdaptively(async () => {
      const duration = await time(() => game.playMove(move));
      const answered = game.getSnapshot().movesCount === snapshot.movesCount + 2;
      if (!answered || game.undo().status !== "success") throw new Error("The AI did not answer the move");
      return duration;
    });
  } finally {
    game.dispose();
  }
}

/** Times whole AI-vs-AI games, each with new seeds. */
function sampleGames(TicTacToe, variant, players) {
  return sampleAdaptively(async (index) => {
    const aiPlayers = players.map(({ engine, difficulty }, side) => aiConfig(engine, difficulty, index * 2 + side + 1));
    const game = new TicTacToe({ mode: "aivsai", variant, aiPlayers });
    try {
      const duration = await time(async () => {
        const result = await game.run();
        if (result.status !== "success") throw new Error(`AI-vs-AI run ended with ${result.status}`);
      });
      return duration;
    } finally {
      game.dispose();
    }
  }, { min: 3, max: 10, targetMs: 10_000 });
}

/** Engines of a variant and every difficulty they offer. */
function engineLevels(TicTacToe, variant) {
  const levels = [];
  for (const engine of builtInEngines(TicTacToe, variant)) {
    if (engine.difficulties.length === 0) levels.push({ engine, difficulty: null });
    for (const difficulty of engine.difficulties) levels.push({ engine, difficulty });
  }
  return levels;
}

const describe = ({ engine, difficulty }) => (difficulty ? `${engine.id} ${difficulty}` : engine.id);
const key = ({ engine, difficulty }) => (difficulty ? `${engine.id}:${difficulty}` : engine.id);

/** Scenarios for the t3core module `t3core`. */
export function createAIScenarios(t3core) {
  const { TicTacToe, VARIANT_IDS } = t3core;
  const scenarios = [];
  for (const variant of VARIANT_IDS) {
    const levels = engineLevels(TicTacToe, variant);
    const prefix = variant === "classic-3x3" ? 2 : 4;
    for (const level of levels) {
      const ai = aiConfig(level.engine, level.difficulty, 1);
      scenarios.push(
        {
          id: `ai-move:${key(level)}:${variant}:opening`,
          label: `AI reply, ${describe(level)}, ${variant}, opening`,
          run: () => sampleReply(TicTacToe, variant, ai, 0),
        },
        {
          id: `ai-move:${key(level)}:${variant}:middle`,
          label: `AI reply, ${describe(level)}, ${variant}, after ${prefix} moves each`,
          run: () => sampleReply(TicTacToe, variant, ai, prefix),
        },
      );
    }

    // Whole games between engines at their normal level. Add a pair here to
    // compare a new engine with the existing ones in the same game.
    const normal = new Map(levels.filter(({ difficulty }) => difficulty === "normal")
      .map((level) => [level.engine.id, level]));
    const pairs = [["alphabeta", "alphabeta"], ["mcts", "mcts"], ["alphabeta", "mcts"]];
    for (const ids of pairs) {
      const pair = ids.map((id) => normal.get(id));
      if (!pair.every(Boolean)) continue;
      scenarios.push({
        id: `ai-game:${pair.map(key).join("-vs-")}:${variant}`,
        label: `AI-vs-AI game, ${pair.map(describe).join(" vs ")}, ${variant}`,
        run: () => sampleGames(TicTacToe, variant, pair),
      });
    }

    if (normal.has("mcts") && variant === "five-in-row-7x7") {
      for (const iterations of [500, 2000, 8000]) {
        const ai = { engine: "mcts", difficulty: "custom", custom: { iterations }, seed: 1 };
        scenarios.push({
          id: `mcts-iterations:${iterations}:${variant}`,
          label: `AI reply, mcts custom with ${iterations} simulations, ${variant}, opening`,
          run: () => sampleReply(TicTacToe, variant, ai, 0),
        });
      }
    }
  }
  return scenarios;
}

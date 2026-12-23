// Runs the built package on the minimum Node.js version declared in engines.node.
// The development tools need a newer Node.js, so this check loads only the build
// output and its runtime dependencies. Run `yarn build` first.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import process from "node:process";

const require = createRequire(import.meta.url);
const { engines } = require("../package.json");
const minimum = /^>=(\d+)\.\d+\.\d+$/.exec(engines.node);
assert(minimum, `engines.node must have the form >=MAJOR.MINOR.PATCH, got ${engines.node}`);
const running = Number(process.versions.node.split(".")[0]);
assert(running >= Number(minimum[1]), `Node.js ${process.version} is below engines.node ${engines.node}`);

// The package resolves itself by name through its exports map.
const builds = { commonjs: require("t3core"), module: await import("t3core") };
const rustBuilds = { commonjs: require("t3core/rust"), module: await import("t3core/rust") };

async function verify(format, core, other, { rustEngines }) {
  const pvp = new core.TicTacToe({ mode: "pvp" });
  let notifications = 0;
  const unsubscribe = pvp.subscribe(() => { notifications++; });
  assert.equal((await pvp.start()).status, "success");
  for (const move of [0, 3, 1, 4, 2]) assert.equal((await pvp.playMove(move)).status, "success");
  const won = pvp.snapshot.gameStatus;
  assert.equal(won.status, "win");
  assert.deepEqual(won.lines, [[0, 1, 2]]);
  assert.equal(pvp.undoTo(1).status, "success");
  assert(notifications > 0 && Object.isFrozen(pvp.snapshot.board));
  unsubscribe();
  pvp.dispose();

  // Two expert players never lose, so a full paced game ends in a draw.
  const ai = new core.TicTacToe({ mode: "aivsai", aiPlayers: [{ difficulty: "expert" }, { difficulty: "expert" }] });
  const run = await ai.run({ moveDelayMs: 1 });
  assert.equal(run.status, "success");
  assert.equal(run.value.status, "draw");
  ai.dispose();

  // The WebAssembly module loads and plays without losing.
  const rust = new core.TicTacToe({
    mode: "aivsai", aiProviders: rustEngines,
    aiPlayers: [{ engine: "alphabeta-rust", difficulty: "expert" }, { difficulty: "expert" }],
  });
  const rustRun = await rust.run();
  assert.equal(rustRun.status, "success");
  assert.equal(rustRun.value.status, "draw");
  rust.dispose();

  // A provider error created by the other build keeps its code.
  const failing = new core.TicTacToe({
    mode: "singleplayer", humanSymbol: "X", ai: { engine: "failing" },
    aiProviders: [{
      id: "failing", version: "1.0.0", supportedVariants: ["classic-3x3"],
      difficulties: [], defaultDifficulty: null, validateOptions: () => ({}),
      create: () => ({
        calculateMove: () => Promise.reject(new other.AIProviderError("ai_timeout", "Search budget exhausted")),
        dispose: () => {},
      }),
    }],
  });
  const failed = await failing.start();
  assert.equal(failed.status, "error");
  assert.equal(failed.error.code, "ai_timeout");
  failing.dispose();
  console.log(`Package OK on Node.js ${process.version}: ${format}`);
}

await verify("commonjs", builds.commonjs, builds.module, rustBuilds.commonjs);
await verify("module", builds.module, builds.commonjs, rustBuilds.module);

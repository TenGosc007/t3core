import core = require("t3core");
import rust = require("t3core/rust");

async function verifyRequire() {
  if (Object.keys(core).sort().join() !==
      "AIProviderError,AI_DIFFICULTIES,AI_ENGINE_IDS,DRAW_REASONS,ENGINE_ERROR_CODES,FORFEIT_REASONS,PLAYER_SYMBOLS,REJECTION_REASONS,SESSION_MODES,SESSION_PHASES," +
      "TicTacToe,VARIANT_IDS,WIN_REASONS,isAIDifficulty,isAIEngineId,isDrawReason,isEngineErrorCode,isForfeitReason,isPlayerSymbol,isRejectionReason,isSessionMode," +
      "isSessionPhase,isVariantId,isWinReason,replayBoard,replayPosition,summarizeGame") {
    throw new Error("Unexpected CommonJS public exports");
  }
  const capabilities: core.GameCapabilities = core.TicTacToe.getCapabilities();
  if (capabilities.defaultAIEngine !== "alphabeta" || !Object.isFrozen(capabilities)) {
    throw new Error("CommonJS capability discovery does not work");
  }
  if (!Object.isFrozen(core.AI_DIFFICULTIES) || !core.isAIDifficulty("expert") || core.isAIDifficulty("random")) {
    throw new Error("CommonJS difficulty enumeration is broken");
  }
  if (!core.isVariantId(core.VARIANT_IDS[0]) || !core.isSessionMode("aivsai") || !core.isPlayerSymbol("X") ||
      core.isVariantId("gomoku") || !core.isVariantId("four-in-row-5x5") || !core.isVariantId("gomoku-15x15") || !core.isVariantId("ultimate-9x9") || !core.isVariantId("vanishing-3x3")) {
    throw new Error("CommonJS setup enumerations are broken");
  }
  const variants: readonly core.SelectableVariant[] = core.TicTacToe.getVariants({ mode: "singleplayer" });
  if (variants[0] !== capabilities.variant || !Object.isFrozen(variants)) {
    throw new Error("CommonJS variant discovery does not work");
  }
  new core.TicTacToe({ mode: "singleplayer", ai: { difficulty: "custom", custom: { mistakeRate: 0 } } }).dispose();
  const demo: core.AivsAiInstance = new core.TicTacToe({ mode: "aivsai" });
  if ((await demo.run({ moveDelayMs: 1 })).status !== "success") {
    throw new Error("CommonJS paced AI-vs-AI run does not work");
  }
  const finished: core.GameSummary | null = core.summarizeGame(demo.getSnapshot());
  if (finished === null || finished.mode !== "aivsai" || finished.players.O.ai?.engine !== "alphabeta") {
    throw new Error("CommonJS game summary does not work");
  }
  demo.dispose();
  const rustGame = new core.TicTacToe({
    mode: "aivsai", aiProviders: rust.rustEngines, aiPlayers: [{ engine: "alphabeta-rust" }, { engine: "alphabeta-rust" }],
  });
  if ((await rustGame.run()).status !== "success") throw new Error("The Rust engine does not play from CommonJS");
  rustGame.dispose();
  const timeout = new core.AIProviderError("ai_timeout", "Search budget exhausted");
  if (timeout.code !== "ai_timeout") throw new Error("Provider errors are unavailable");
  // A provider error from the CommonJS build keeps its code in an ES module build session.
  const esm = await import("t3core");
  const failingProvider: core.AIProvider<"failing"> = {
    id: "failing", version: "1.0.0", supportedVariants: ["classic-3x3"],
    difficulties: [], defaultDifficulty: null, validateOptions: () => ({}),
    create: () => ({ calculateMove: () => Promise.reject(timeout), dispose: () => {} }),
  };
  const failing = new esm.TicTacToe({
    mode: "aivsai", aiProviders: [failingProvider], aiPlayers: [{ engine: "failing" }, { engine: "failing" }],
  });
  const failed = await failing.step();
  if (failed.status !== "error" || failed.error.code !== "ai_timeout") {
    throw new Error("Provider error codes are lost between the CommonJS and ES module builds");
  }
  failing.dispose();
  const pvp: core.PvPInstance = new core.TicTacToe({ mode: "pvp" });
  const { getSnapshot, subscribe } = pvp;
  const state: core.SnapshotFor<"pvp"> = getSnapshot();
  let notifications = 0;
  const unsubscribe = subscribe(() => { notifications++; });
  await pvp.start();
  unsubscribe();
  await pvp.restart();
  if (state.phase !== "idle" || notifications !== 1 || !Object.isFrozen(getSnapshot())) {
    throw new Error("CommonJS observation or cleanup is broken");
  }
  if (pvp.forfeit("O").status !== "success" || !core.isForfeitReason("resignation") || !core.isWinReason("line")) {
    throw new Error("CommonJS forfeit does not work");
  }
  await pvp.restart();
  if (pvp.agreeDraw().status !== "success" || pvp.gameStatus.status !== "draw" || !core.isDrawReason(pvp.gameStatus.reason)) {
    throw new Error("CommonJS agreed draw does not work");
  }
  pvp.dispose();
  if (getSnapshot().phase !== "disposed") throw new Error("CommonJS disposal is broken");
}

void verifyRequire().catch((error) => { throw error; });

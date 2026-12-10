import core = require("t3core");

async function verifyRequire() {
  if (Object.keys(core).sort().join() !==
      "AIProviderError,AI_DIFFICULTIES,PLAYER_SYMBOLS,REJECTION_REASONS,SESSION_MODES,SESSION_PHASES,TicTacToe,VARIANT_IDS," +
      "isAIDifficulty,isPlayerSymbol,isRejectionReason,isSessionMode,isSessionPhase,isVariantId") {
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
      core.isVariantId("gomoku")) {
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
  demo.dispose();
  const timeout = new core.AIProviderError("ai_timeout", "Search budget exhausted");
  if (timeout.code !== "ai_timeout") throw new Error("Provider errors are unavailable");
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
  pvp.dispose();
  if (getSnapshot().phase !== "disposed") throw new Error("CommonJS disposal is broken");
}

void verifyRequire().catch((error) => { throw error; });

// AI engines to measure, read from the measured version.

/**
 * Engines a version ships for a variant. Without `aiProviders`,
 * getCapabilities() lists only built-in engines, so a new one, for example
 * compiled to WebAssembly, is measured without changes to the suites.
 */
export function builtInEngines(TicTacToe, variant) {
  return TicTacToe.getCapabilities({ variant }).aiEngines;
}

/** AI configuration for an engine, with a seed only when it accepts one. */
export function aiConfig(engine, difficulty, seed) {
  return {
    engine: engine.id,
    ...(difficulty ? { difficulty } : {}),
    ...(engine.acceptsSeed ? { seed } : {}),
  };
}

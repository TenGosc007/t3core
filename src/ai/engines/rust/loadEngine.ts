import { AIProviderError } from "@/ai/providers/AIProviderError";

import * as bindings from "./generated/engine_bg";
import { WASM_BASE64 } from "./generated/wasmBase64";

// TypeScript declares WebAssembly only together with the DOM, which the library
// does not depend on. This is the part used here.
declare const WebAssembly: {
  instantiate(bytes: Uint8Array, imports: Readonly<Record<string, object>>): Promise<{
    readonly instance: { readonly exports: { readonly __wbindgen_start: () => void } };
  }>;
};

/** The search functions of the Rust module, callable once it is instantiated. */
export type RustEngine = {
  readonly classicBestMoves: typeof bindings.classicBestMoves;
  readonly lineBestMoves: typeof bindings.lineBestMoves;
  readonly lineNearbyMoves: typeof bindings.lineNearbyMoves;
  readonly ultimateBestMoves: typeof bindings.ultimateBestMoves;
  readonly ultimateLegalMoves: typeof bindings.ultimateLegalMoves;
  readonly vanishingBestMoves: typeof bindings.vanishingBestMoves;
  readonly vanishingNearbyMoves: typeof bindings.vanishingNearbyMoves;
};

const engine: RustEngine = Object.freeze({
  classicBestMoves: bindings.classicBestMoves,
  lineBestMoves: bindings.lineBestMoves,
  lineNearbyMoves: bindings.lineNearbyMoves,
  ultimateBestMoves: bindings.ultimateBestMoves,
  ultimateLegalMoves: bindings.ultimateLegalMoves,
  vanishingBestMoves: bindings.vanishingBestMoves,
  vanishingNearbyMoves: bindings.vanishingNearbyMoves,
});

let loading: Promise<RustEngine> | null = null;

async function instantiate(): Promise<RustEngine> {
  try {
    const bytes = Uint8Array.from(atob(WASM_BASE64), (character) => character.charCodeAt(0));
    // The module imports the functions of its bindings under their file name.
    const { instance } = await WebAssembly.instantiate(bytes, { "./engine_bg.js": bindings });
    bindings.__wbg_set_wasm(instance.exports);
    instance.exports.__wbindgen_start();
    return engine;
  } catch (error) {
    // Let the next calculation try again.
    loading = null;
    const reason = error instanceof Error ? error.message : String(error);
    throw new AIProviderError("ai_initialization_failed", "The Rust engine could not start: " + reason);
  }
}

/**
 * Compiles and instantiates the WebAssembly module on the first call. Every
 * game shares the one instance: a search is synchronous and leaves nothing in it
 * but the line layout of the board sizes seen so far, so games cannot affect
 * each other and there is nothing to dispose.
 * @throws {AIProviderError} ai_initialization_failed when WebAssembly is
 *   missing or a Content Security Policy blocks it.
 */
export function loadEngine(): Promise<RustEngine> {
  loading ??= instantiate();
  return loading;
}

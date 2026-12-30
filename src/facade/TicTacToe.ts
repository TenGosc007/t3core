import type { CapabilitiesOptions, GameCapabilities, SelectableVariant, VariantsOptions } from "./catalog/types";
import type { TicTacToeConstructor, TicTacToeOptions } from "./types";
import type { AIProvider } from "@/ai/providers/types";
import type { VariantDescriptor } from "@/game/contracts";

import { isVariantId } from "@/game/constants";
import { isSessionMode } from "@/sessions/constants";

import { buildSession } from "./buildSession";
import { listVariants } from "./catalog/listVariants";
import { ProviderCatalog } from "./catalog/ProviderCatalog";
import { createInstance } from "./instances";
import { validateQueryOptions } from "./validateOptions";

/** Narrow a catalog descriptor to an implemented variant ID; contract tests keep both lists equal. */
function isSelectableVariant(descriptor: VariantDescriptor): descriptor is SelectableVariant {
  return isVariantId(descriptor.id);
}

/** Construction is synchronous; concrete facades expose only their mode's actions. */
class TicTacToeImpl {
  constructor(options: TicTacToeOptions<readonly AIProvider[]>) {
    return createInstance(buildSession(options));
  }

  static getCapabilities(options: CapabilitiesOptions = {}): GameCapabilities {
    validateQueryOptions(options, "Capabilities", ["variant", "aiProviders"]);
    if (options.variant !== undefined && typeof options.variant !== "string") {
      throw new TypeError("Variant must be a string identifier.");
    }
    return new ProviderCatalog(options.variant, options.aiProviders).capabilities();
  }

  static getVariants(options: VariantsOptions = {}): readonly SelectableVariant[] {
    validateQueryOptions(options, "Variants", ["mode", "aiProviders"]);
    if (options.mode !== undefined && typeof options.mode !== "string") {
      throw new TypeError("Mode must be a string identifier.");
    }
    if (options.mode !== undefined && !isSessionMode(options.mode)) {
      throw new RangeError("Unsupported game mode: " + String(options.mode));
    }
    return Object.freeze(listVariants(options.mode, options.aiProviders).filter(isSelectableVariant));
  }

}

/**
 * Creates a framework-independent Tic Tac Toe game with mode-specific actions.
 * Construction makes no moves. Subscribe and render once before calling start()
 * in human and remote modes, or step()/run() in AI-vs-AI. O always starts; symbols are O and X.
 * Call dispose() when permanently removing the game.
 * @example
 * const game = new TicTacToe({ mode: "singleplayer" });
 * const unsubscribe = game.subscribe(() => render(game.getSnapshot()));
 * render(game.getSnapshot());
 * await game.start();
 * // On permanent removal: unsubscribe(); game.dispose();
 */
// TypeScript needs this overload boundary for mode-dependent constructor results.
// Source and installed-consumer tests verify the concrete instance types.
export const TicTacToe: TicTacToeConstructor =
  TicTacToeImpl as unknown as TicTacToeConstructor;

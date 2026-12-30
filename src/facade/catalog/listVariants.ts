import type { AIProvider } from "@/ai/providers/types";
import type { VariantDescriptor } from "@/game/contracts";
import type { SessionMode } from "@/sessions/state/types";
import type { GameStrategy } from "@/strategies/strategies.types";

import { listGameStrategies } from "@/strategies/strategies";

import { ProviderCatalog } from "./ProviderCatalog";

/**
 * Variants that support a mode, in rule catalog order. Every variant supports
 * pvp and remote, so an omitted mode lists them all. Provider metadata is validated for
 * each variant even when no mode filters the result.
 */
export function listVariants(
  mode: SessionMode | undefined,
  providers: readonly AIProvider[] = [],
  ruleCatalog?: ReadonlyMap<string, GameStrategy>,
): readonly VariantDescriptor[] {
  const supported = listGameStrategies(ruleCatalog).filter(({ descriptor }) =>
    new ProviderCatalog(descriptor.id, providers, ruleCatalog).capabilities().modes.includes(mode ?? "pvp"));
  return Object.freeze(supported.map(({ descriptor }) => descriptor));
}

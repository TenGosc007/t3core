import type { AICustomParameters, AIEngineMetadata, AIProvider } from "@/ai/providers/types";
import type { VariantDescriptor, VariantId } from "@/game/contracts";
import type { SessionMode } from "@/sessions/state/types";

/** Variant and additional providers to inspect without creating AI strategies. */
export type CapabilitiesOptions = {
  /** Variant to inspect; defaults to classic-3x3. */
  readonly variant?: VariantId;
  /** Additional providers included alongside built-ins for this query only. */
  readonly aiProviders?: readonly AIProvider[];
};

/** Mode filter and additional providers for listing variants without creating AI strategies. */
export type VariantsOptions = {
  /** Mode the variants must support; omitted lists every implemented variant. */
  readonly mode?: SessionMode;
  /** Additional providers included alongside built-ins for this query only. */
  readonly aiProviders?: readonly AIProvider[];
};

/**
 * Descriptor of an implemented variant, returned by `getVariants()`. Its ID is
 * typed as {@link VariantId}, so it can be passed to `getCapabilities()` and the
 * constructor without a guard.
 */
export type SelectableVariant = VariantDescriptor & {
  /** Implemented variant identifier. */
  readonly id: VariantId;
};

/**
 * Frozen metadata of one engine compatible with the queried variant, with its
 * option metadata resolved for that variant. Contains no factories.
 */
export type AIEngineCapabilities = Omit<
  AIEngineMetadata, "supportedVariants" | "acceptsSeed" | "customParameters" | "algorithm" | "implementation"
> & {
  /** Whether the engine accepts a seed option; false when its provider omits acceptsSeed. */
  readonly acceptsSeed: boolean;
  /** Parameters of the custom difficulty on this variant, or null when the engine has none. */
  readonly customParameters: AICustomParameters | null;
  /** Search algorithm, shared by engines that implement the same one; null when the provider omits it. */
  readonly algorithm: string | null;
  /** Language the engine is written in, typescript for built-in engines; null when the provider omits it. */
  readonly implementation: string | null;
};

/** Frozen metadata describing available play modes and compatible AI engines. */
export type GameCapabilities = {
  /** Resolved metadata for the queried variant. */
  readonly variant: VariantDescriptor;
  /** Supported modes; a variant without compatible AI engines exposes only pvp and remote. */
  readonly modes: readonly SessionMode[];
  /** alphabeta when compatible, otherwise null; custom engines are never implicit defaults. */
  readonly defaultAIEngine: string | null;
  /** Compatible engine metadata only; contains no factories or engine instances. */
  readonly aiEngines: readonly AIEngineCapabilities[];
};

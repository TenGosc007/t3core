import type { GameCapabilities } from "./types";
import type { AICustomParameters, AIProvider, AIStrategy } from "@/ai/providers/types";
import type { GameStrategy } from "@/strategies/strategies.types";

import { CUSTOM_DIFFICULTY } from "@/ai/difficulty";
import { BUILTIN_PROVIDERS } from "@/ai/providers/builtins";
import { SESSION_MODES } from "@/sessions/constants";
import { resolveGameStrategy } from "@/strategies/strategies";

import { normalizeCustomOptions, resolveCustomParameters } from "./customParameters";

function isOptionsObject(value: unknown): value is object {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Return the requested or default difficulty; undefined when the engine has none.
 * custom is accepted when the engine has custom parameters for the catalog's variant.
 */
function resolveDifficulty(
  provider: Pick<CatalogProvider, "id" | "difficulties" | "defaultDifficulty" | "customParameters">,
  requested: unknown,
): string | undefined {
  if (requested === undefined) return provider.defaultDifficulty ?? undefined;
  if (requested === CUSTOM_DIFFICULTY && provider.customParameters !== null) return requested;
  if (typeof requested !== "string" || !provider.difficulties.includes(requested)) {
    throw new TypeError("Unsupported difficulty for AI engine " + provider.id);
  }
  return requested;
}

/**
 * Engines with custom parameters reserve the custom option: it is required with
 * the custom difficulty, normalized against the parameters, and rejected otherwise.
 */
function resolveCustom(
  options: Record<string, unknown>,
  difficulty: string | undefined,
  parameters: AICustomParameters,
): void {
  if (difficulty === CUSTOM_DIFFICULTY) options.custom = normalizeCustomOptions(parameters, options.custom);
  else if (options.custom === undefined) delete options.custom;
  else throw new TypeError("AI option custom requires difficulty: custom.");
}

const PVP_ONLY = Object.freeze(["pvp"] as const);

/** A frozen provider copy whose option metadata is resolved for the catalog's variant. */
type CatalogProvider = Omit<AIProvider, "acceptsSeed" | "customParameters"> & {
  readonly acceptsSeed: boolean;
  readonly customParameters: AICustomParameters | null;
};

/** Per-construction catalog. No global registrations or engine initialization. */
export class ProviderCatalog {
  readonly rules: GameStrategy;
  private readonly _providers = new Map<string, CatalogProvider>();

  constructor(
    variant?: string,
    providers: readonly AIProvider[] = [],
    ruleCatalog?: ReadonlyMap<string, GameStrategy>,
    builtins: readonly AIProvider[] = BUILTIN_PROVIDERS,
  ) {
    this.rules = resolveGameStrategy({ variant }, ruleCatalog);
    for (const provider of [...builtins, ...providers]) {
      this._validateMetadata(provider);
      if (this._providers.has(provider.id)) throw new TypeError("Duplicate AI provider: " + provider.id);
      // Copy metadata so later application mutations cannot change this catalog.
      this._providers.set(provider.id, Object.freeze({
        id: provider.id, version: provider.version,
        supportedVariants: Object.freeze([...provider.supportedVariants]),
        difficulties: Object.freeze([...provider.difficulties]),
        defaultDifficulty: provider.defaultDifficulty,
        acceptsSeed: provider.acceptsSeed === true,
        customParameters: resolveCustomParameters(provider, this.rules.descriptor.id),
        validateOptions: provider.validateOptions.bind(provider),
        create: provider.create.bind(provider),
      }));
    }
  }

  capabilities(): GameCapabilities {
    const compatible = [...this._providers.values()].filter((provider) =>
      provider.supportedVariants.includes(this.rules.descriptor.id));
    return Object.freeze({
      variant: this.rules.descriptor,
      modes: compatible.length > 0 ? SESSION_MODES : PVP_ONLY,
      defaultAIEngine: compatible.some((provider) => provider.id === "alphabeta") ? "alphabeta" : null,
      aiEngines: Object.freeze(compatible.map(({
        id, version, difficulties, defaultDifficulty, acceptsSeed, customParameters,
      }) => Object.freeze({ id, version, difficulties, defaultDifficulty, acceptsSeed, customParameters }))),
    });
  }

  /** Validate every player's configuration before any factory is invoked. */
  prepare(config: object = {}): () => AIStrategy {
    if (!isOptionsObject(config)) throw new TypeError("AI configuration must be an object.");
    const provider = this._resolveProvider("engine" in config ? config.engine : undefined);
    const options: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(config)) if (key !== "engine") options[key] = value;
    // Without a default, treat an explicit undefined like an omitted key, as the
    // optional TypeScript property allows; providers without difficulties reject it.
    const difficulty = resolveDifficulty(provider, options.difficulty);
    if (difficulty === undefined) delete options.difficulty;
    else options.difficulty = difficulty;
    if (provider.customParameters !== null) resolveCustom(options, difficulty, provider.customParameters);
    const normalized = provider.validateOptions(options);
    if (!isOptionsObject(normalized)) {
      throw new TypeError("AI option validation must return an options object.");
    }
    return () => provider.create(normalized);
  }

  /** Resolve an explicit or default engine that supports this catalog's variant. */
  private _resolveProvider(selectedEngine: unknown): CatalogProvider {
    const engine = selectedEngine === undefined ? this.capabilities().defaultAIEngine : selectedEngine;
    if (typeof engine !== "string") throw new TypeError("No default AI engine for this variant.");
    const provider = this._providers.get(engine);
    if (!provider) throw new RangeError("Unknown AI engine: " + engine);
    if (!provider.supportedVariants.includes(this.rules.descriptor.id)) {
      throw new RangeError("AI engine " + engine + " does not support " + this.rules.descriptor.id);
    }
    return provider;
  }

  private _validateMetadata(provider: AIProvider): void {
    if (!provider || typeof provider.id !== "string" || !provider.id.trim() ||
        typeof provider.version !== "string" || !provider.version.trim() ||
        !Array.isArray(provider.supportedVariants) ||
        !provider.supportedVariants.every((variant) => typeof variant === "string" && variant.length > 0) ||
        !Array.isArray(provider.difficulties) ||
        !provider.difficulties.every((level) => typeof level === "string" && level.length > 0) ||
        new Set(provider.supportedVariants).size !== provider.supportedVariants.length ||
        new Set(provider.difficulties).size !== provider.difficulties.length ||
        (provider.difficulties.length === 0
          ? provider.defaultDifficulty !== null
          : typeof provider.defaultDifficulty !== "string" || !provider.difficulties.includes(provider.defaultDifficulty)) ||
        (provider.acceptsSeed !== undefined && typeof provider.acceptsSeed !== "boolean") ||
        typeof provider.validateOptions !== "function" || typeof provider.create !== "function") {
      throw new TypeError("Invalid AI provider metadata.");
    }
    if (provider.difficulties.includes(CUSTOM_DIFFICULTY)) {
      throw new TypeError("Invalid AI provider metadata: the difficulty name custom is reserved.");
    }
  }
}

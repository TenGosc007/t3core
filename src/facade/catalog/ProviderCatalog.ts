import type { GameCapabilities } from "./types";
import type { BuiltinProvider } from "@/ai/providers/builtins";
import type { AIPlayerSummary } from "@/ai/providers/players";
import type { AICustomParameters, AIProvider, AIStrategy } from "@/ai/providers/types";
import type { SessionMode } from "@/sessions/state/types";
import type { GameStrategy } from "@/strategies/strategies.types";

import { CUSTOM_DIFFICULTY } from "@/ai/difficulty";
import { BUILTIN_PROVIDERS } from "@/ai/providers/builtins";
import { BUILTIN_ENGINE, externalPlayer } from "@/ai/providers/players";
import { SESSION_MODES } from "@/sessions/constants";
import { resolveGameStrategy } from "@/strategies/strategies";

import { normalizeCustomOptions, resolveCustomParameters } from "./customParameters";
import { validateProviderMetadata } from "./providerMetadata";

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
    throw new TypeError("Unsupported difficulty for AI engine " + provider.id + ": " + String(requested));
  }
  return requested;
}

/**
 * Engines with custom parameters reserve the custom option: it is required with
 * the custom difficulty, normalized against the parameters, and rejected otherwise.
 * Returns the normalized parameters, or null for another difficulty.
 */
function resolveCustom(
  options: Record<string, unknown>,
  difficulty: string | undefined,
  parameters: AICustomParameters,
): Readonly<Record<string, number>> | null {
  if (difficulty === CUSTOM_DIFFICULTY) {
    const custom = normalizeCustomOptions(parameters, options.custom);
    options.custom = custom;
    return custom;
  }
  if (options.custom !== undefined) throw new TypeError("AI option custom requires difficulty: custom.");
  delete options.custom;
  return null;
}

/** The seed of an engine that declares one; an engine may use the name for something else otherwise. */
function readSeed(provider: Pick<CatalogProvider, "acceptsSeed">, { seed }: Record<string, unknown>): number | null {
  return provider.acceptsSeed && typeof seed === "number" && Number.isFinite(seed) ? seed : null;
}

/** The modes that need no AI engine. */
const MODES_WITHOUT_AI = Object.freeze(["pvp", "remote"] as const satisfies readonly SessionMode[]);

/** A frozen provider copy whose option metadata is resolved for the catalog's variant. */
type CatalogProvider = Omit<AIProvider, "acceptsSeed" | "customParameters" | "algorithm" | "implementation"> & {
  readonly acceptsSeed: boolean;
  readonly customParameters: AICustomParameters | null;
  readonly algorithm: string | null;
  readonly implementation: string | null;
  /**
   * Describes a player from its validated options. Only an engine that ships
   * with t3core has one; an engine from aiProviders is described as external,
   * with the settings that its metadata declares.
   */
  readonly describe: ((options: object) => AIPlayerSummary) | null;
};

/**
 * Validates a provider's metadata and copies it, resolved for one variant, so
 * later application mutations cannot change a catalog.
 */
function toCatalogProvider(
  provider: AIProvider,
  position: string,
  variantId: string,
  describe: CatalogProvider["describe"],
): CatalogProvider {
  const name = validateProviderMetadata(provider, position);
  return Object.freeze({
    id: provider.id, version: provider.version,
    supportedVariants: Object.freeze([...provider.supportedVariants]),
    difficulties: Object.freeze([...provider.difficulties]),
    defaultDifficulty: provider.defaultDifficulty,
    acceptsSeed: provider.acceptsSeed === true,
    customParameters: resolveCustomParameters(provider, variantId, name),
    algorithm: provider.algorithm ?? null,
    implementation: provider.implementation ?? null,
    validateOptions: provider.validateOptions.bind(provider),
    create: provider.create.bind(provider),
    describe,
  });
}

const BUILTIN_POSITION = "built-in providers";
/** The frozen catalog entries of the shipped engines, once per variant: their metadata never changes. */
const builtinEntries = new Map<string, readonly CatalogProvider[]>();

/** Catalog entries of built-in providers; cached for the shipped list, which is frozen. */
function catalogBuiltins(builtins: readonly BuiltinProvider[], variantId: string): readonly CatalogProvider[] {
  const build = () => builtins.map((provider) =>
    toCatalogProvider(provider, BUILTIN_POSITION, variantId, provider.describe.bind(provider)));
  if (builtins !== BUILTIN_PROVIDERS) return build();
  let entries = builtinEntries.get(variantId);
  if (entries === undefined) {
    entries = Object.freeze(build());
    builtinEntries.set(variantId, entries);
  }
  return entries;
}

/** A validated AI player: its strategy factory and its description for snapshots. */
export type PreparedPlayer = {
  readonly create: () => AIStrategy;
  readonly summary: AIPlayerSummary;
};

/** Per-construction catalog. No global registrations or engine initialization. */
export class ProviderCatalog {
  readonly rules: GameStrategy;
  private readonly _providers = new Map<string, CatalogProvider>();

  constructor(
    variant?: string,
    providers: readonly AIProvider[] = [],
    ruleCatalog?: ReadonlyMap<string, GameStrategy>,
    builtins: readonly BuiltinProvider[] = BUILTIN_PROVIDERS,
  ) {
    this.rules = resolveGameStrategy({ variant }, ruleCatalog);
    const variantId = this.rules.descriptor.id;
    for (const entry of catalogBuiltins(builtins, variantId)) this._providers.set(entry.id, entry);
    // Array.from visits holes, so a sparse aiProviders entry is reported instead of skipped.
    Array.from(providers, (provider, index) => {
      const position = "aiProviders[" + index + "]";
      const entry = toCatalogProvider(provider, position, variantId, null);
      if (this._providers.has(entry.id)) {
        throw new TypeError("Duplicate AI provider ID " + entry.id + " in " + position + ".");
      }
      this._providers.set(entry.id, entry);
    });
  }

  capabilities(): GameCapabilities {
    const compatible = [...this._providers.values()].filter((provider) =>
      provider.supportedVariants.includes(this.rules.descriptor.id));
    const hasAlphaBeta = compatible.some((provider) => provider.id === BUILTIN_ENGINE.ALPHA_BETA);
    return Object.freeze({
      variant: this.rules.descriptor,
      modes: compatible.length > 0 ? SESSION_MODES : MODES_WITHOUT_AI,
      defaultAIEngine: hasAlphaBeta ? BUILTIN_ENGINE.ALPHA_BETA : null,
      aiEngines: Object.freeze(compatible.map(({
        id, version, difficulties, defaultDifficulty, acceptsSeed, customParameters, algorithm, implementation,
      }) => Object.freeze({
        id, version, difficulties, defaultDifficulty, acceptsSeed, customParameters, algorithm, implementation,
      }))),
    });
  }

  /** Validate every player's configuration before any factory is invoked. */
  prepare(config: object = {}): PreparedPlayer {
    if (!isOptionsObject(config)) throw new TypeError("AI configuration must be an object.");
    const provider = this._resolveProvider("engine" in config ? config.engine : undefined);
    const options: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(config)) if (key !== "engine") options[key] = value;
    // Without a default, treat an explicit undefined like an omitted key, as the
    // optional TypeScript property allows; providers without difficulties reject it.
    const difficulty = resolveDifficulty(provider, options.difficulty);
    if (difficulty === undefined) delete options.difficulty;
    else options.difficulty = difficulty;
    const custom = provider.customParameters === null
      ? null
      : resolveCustom(options, difficulty, provider.customParameters);
    // Read before validateOptions(), which receives the object and could change it.
    const configuration = { difficulty: difficulty ?? null, custom, seed: readSeed(provider, options) };
    const normalized = provider.validateOptions(options);
    if (!isOptionsObject(normalized)) {
      throw new TypeError("AI option validation must return an options object.");
    }
    return {
      create: () => provider.create(normalized),
      summary: provider.describe === null ? externalPlayer(provider.id, configuration) : provider.describe(normalized),
    };
  }

  /** Resolve an explicit or default engine that supports this catalog's variant. */
  private _resolveProvider(selectedEngine: unknown): CatalogProvider {
    if (selectedEngine !== undefined && typeof selectedEngine !== "string") {
      throw new TypeError("AI engine must be a string identifier.");
    }
    const engine = selectedEngine ?? this.capabilities().defaultAIEngine;
    if (engine === null) throw new TypeError("No default AI engine for this variant.");
    const provider = this._providers.get(engine);
    if (!provider) throw new RangeError("Unknown AI engine: " + engine);
    if (!provider.supportedVariants.includes(this.rules.descriptor.id)) {
      throw new RangeError("AI engine " + engine + " does not support " + this.rules.descriptor.id);
    }
    return provider;
  }
}

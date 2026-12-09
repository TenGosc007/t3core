import type { AICustomParameters, AIParameterSpec, AIProvider } from "@/ai/providers/types";

const INVALID = "Invalid AI provider metadata: ";

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function copySpec(value: unknown, path: string): AIParameterSpec {
  if (!isRecord(value)) throw new TypeError(INVALID + path + " must be an object.");
  const { type, min, max, default: fallback } = value;
  if (type !== "integer" && type !== "number") {
    throw new TypeError(INVALID + path + ".type must be integer or number.");
  }
  if (typeof min !== "number" || typeof max !== "number" || typeof fallback !== "number" ||
      ![min, max, fallback].every(Number.isFinite)) {
    throw new TypeError(INVALID + path + " needs finite min, max and default.");
  }
  if (type === "integer" && ![min, max, fallback].every(Number.isInteger)) {
    throw new TypeError(INVALID + path + " needs integer bounds and default.");
  }
  if (min > fallback || fallback > max) {
    throw new TypeError(INVALID + path + ".default must lie within min and max.");
  }
  return Object.freeze({ type, min, max, default: fallback });
}

function copyParameters(value: unknown, path: string): AICustomParameters {
  if (!isRecord(value) || Object.keys(value).length === 0) {
    throw new TypeError(INVALID + path + " must list at least one parameter.");
  }
  return Object.freeze(Object.fromEntries(
    Object.entries(value).map(([name, spec]) => [name, copySpec(spec, path + "." + name)]),
  ));
}

/**
 * Validates every variant's custom difficulty parameters and copies those of one variant,
 * so later mutation of the provider object cannot change the catalog.
 * @returns Frozen parameters for the variant, or null when the provider has none for it.
 * @throws {TypeError} If an entry names an unsupported variant or a parameter is malformed.
 */
export function resolveCustomParameters(provider: AIProvider, variant: string): AICustomParameters | null {
  const value: unknown = provider.customParameters;
  if (value === undefined) return null;
  if (!isRecord(value)) throw new TypeError(INVALID + "customParameters must be an object.");
  let resolved: AICustomParameters | null = null;
  for (const [variantId, parameters] of Object.entries(value)) {
    if (!provider.supportedVariants.includes(variantId)) {
      throw new TypeError(INVALID + "customParameters names unsupported variant " + variantId + ".");
    }
    const copy = copyParameters(parameters, "customParameters." + variantId);
    if (variantId === variant) resolved = copy;
  }
  return resolved;
}

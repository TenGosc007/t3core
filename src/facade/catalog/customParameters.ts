import type { AICustomParameters, AIParameterSpec, AIProvider } from "@/ai/providers/types";

import { metadataError } from "./providerMetadata";

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function copySpec(provider: string, value: unknown, path: string): AIParameterSpec {
  if (!isRecord(value)) throw metadataError(provider, path + " must be an object.");
  const { type, min, max, default: fallback } = value;
  if (type !== "integer" && type !== "number") {
    throw metadataError(provider, path + ".type must be integer or number.");
  }
  if (typeof min !== "number" || typeof max !== "number" || typeof fallback !== "number" ||
      ![min, max, fallback].every(Number.isFinite)) {
    throw metadataError(provider, path + " needs finite min, max and default.");
  }
  if (type === "integer" && ![min, max, fallback].every(Number.isInteger)) {
    throw metadataError(provider, path + " needs integer bounds and default.");
  }
  if (min > fallback || fallback > max) {
    throw metadataError(provider, path + ".default must lie within min and max.");
  }
  return Object.freeze({ type, min, max, default: fallback });
}

function copyParameters(provider: string, value: unknown, path: string): AICustomParameters {
  if (!isRecord(value) || Object.keys(value).length === 0) {
    throw metadataError(provider, path + " must list at least one parameter.");
  }
  return Object.freeze(Object.fromEntries(
    Object.entries(value).map(([name, spec]) => [name, copySpec(provider, spec, path + "." + name)]),
  ));
}

/**
 * Validates every variant's custom difficulty parameters and copies those of one variant,
 * so later mutation of the provider object cannot change the catalog.
 * @param name - The provider's name in errors, from validateProviderMetadata().
 * @returns Frozen parameters for the variant, or null when the provider has none for it.
 * @throws {TypeError} If an entry names an unsupported variant or a parameter is malformed.
 */
export function resolveCustomParameters(
  provider: AIProvider,
  variant: string,
  name: string,
): AICustomParameters | null {
  const value: unknown = provider.customParameters;
  if (value === undefined) return null;
  if (!isRecord(value)) throw metadataError(name, "customParameters must be an object.");
  let resolved: AICustomParameters | null = null;
  for (const [variantId, parameters] of Object.entries(value)) {
    if (!provider.supportedVariants.includes(variantId)) {
      throw metadataError(name, "customParameters names unsupported variant " + variantId + ".");
    }
    const copy = copyParameters(name, parameters, "customParameters." + variantId);
    if (variantId === variant) resolved = copy;
  }
  return resolved;
}

function normalizeValue(name: string, spec: AIParameterSpec, value: unknown): number {
  if (value === undefined) return spec.default;
  if (typeof value !== "number" || !Number.isFinite(value) || (spec.type === "integer" && !Number.isInteger(value))) {
    throw new TypeError("Custom AI parameter " + name + " must be a finite " +
      (spec.type === "integer" ? "integer." : "number."));
  }
  if (value < spec.min || value > spec.max) {
    throw new RangeError("Custom AI parameter " + name + " must be between " + spec.min + " and " + spec.max + ".");
  }
  return value;
}

/**
 * Fills defaults and checks a custom difficulty configuration against the
 * engine's parameters for the catalog's variant. Undefined values count as omitted.
 * @returns A frozen object with a value for every parameter.
 * @throws {TypeError} If the configuration is not an object, names an unknown
 *   parameter, or has a value that is not a finite number (or integer).
 * @throws {RangeError} If a value lies outside its parameter's range.
 */
export function normalizeCustomOptions(parameters: AICustomParameters, value: unknown): Readonly<Record<string, number>> {
  if (!isRecord(value)) throw new TypeError("The custom AI difficulty requires a custom options object.");
  const hasOwn = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);
  for (const key of Object.keys(value)) {
    if (!hasOwn(parameters, key)) throw new TypeError("Unsupported custom AI parameter: " + key);
  }
  // Read only own values, so an inherited property such as constructor never replaces a default.
  return Object.freeze(Object.fromEntries(Object.entries(parameters).map(([name, spec]) =>
    [name, normalizeValue(name, spec, hasOwn(value, name) ? value[name] : undefined)])));
}

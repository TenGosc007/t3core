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

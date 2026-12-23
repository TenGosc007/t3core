import type { AIProvider } from "@/ai/providers/types";

import { CUSTOM_DIFFICULTY } from "@/ai/difficulty";

/**
 * A metadata error that names the provider and the field, for example
 * `Invalid AI provider metadata in aiProviders[1] (deep): version must be a nonempty string.`
 * @param provider - The provider's position, with its ID once that is known to be valid.
 */
export function metadataError(provider: string, detail: string): TypeError {
  return new TypeError("Invalid AI provider metadata in " + provider + ": " + detail);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** A list of distinct nonempty names, such as supportedVariants or difficulties. */
function checkNames(provider: string, field: string, value: unknown): void {
  if (!Array.isArray(value)) throw metadataError(provider, field + " must be an array.");
  if (!value.every((name) => typeof name === "string" && name.length > 0)) {
    throw metadataError(provider, field + " must contain only nonempty strings.");
  }
  const duplicate = value.find((name, index) => value.indexOf(name) !== index);
  if (duplicate !== undefined) throw metadataError(provider, field + " lists " + duplicate + " more than once.");
}

/** The optional fields that only describe the engine to setup screens. */
function checkDescriptiveFields(provider: AIProvider, name: string): void {
  if (provider.acceptsSeed !== undefined && typeof provider.acceptsSeed !== "boolean") {
    throw metadataError(name, "acceptsSeed must be a boolean when present.");
  }
  for (const field of ["algorithm", "implementation"] as const) {
    if (provider[field] !== undefined && !isNonEmptyString(provider[field])) {
      throw metadataError(name, field + " must be a nonempty string when present.");
    }
  }
}

/**
 * Checks a provider's identity, compatibility and difficulty metadata, one field at a time.
 * customParameters is checked separately, against the resolved variant.
 * @param position - Where the provider was supplied, such as `aiProviders[0]`.
 * @returns The provider's name for later errors: the position and its ID.
 * @throws {TypeError} Naming the provider and the first invalid field.
 */
export function validateProviderMetadata(provider: AIProvider, position: string): string {
  if (provider === null || (typeof provider !== "object" && typeof provider !== "function")) {
    throw metadataError(position, "the provider must be an object.");
  }
  if (!isNonEmptyString(provider.id)) throw metadataError(position, "id must be a nonempty string.");
  const name = position + " (" + provider.id + ")";
  if (!isNonEmptyString(provider.version)) throw metadataError(name, "version must be a nonempty string.");
  checkNames(name, "supportedVariants", provider.supportedVariants);
  checkNames(name, "difficulties", provider.difficulties);
  if (provider.difficulties.includes(CUSTOM_DIFFICULTY)) {
    throw metadataError(name, "the difficulty name custom is reserved.");
  }
  if (provider.difficulties.length === 0) {
    if (provider.defaultDifficulty !== null) {
      throw metadataError(name, "defaultDifficulty must be null when difficulties is empty.");
    }
  } else if (typeof provider.defaultDifficulty !== "string" ||
      !provider.difficulties.includes(provider.defaultDifficulty)) {
    throw metadataError(name, "defaultDifficulty must be one of difficulties.");
  }
  checkDescriptiveFields(provider, name);
  if (typeof provider.validateOptions !== "function") throw metadataError(name, "validateOptions must be a function.");
  if (typeof provider.create !== "function") throw metadataError(name, "create must be a function.");
  return name;
}

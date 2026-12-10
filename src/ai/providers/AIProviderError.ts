/** Failure categories a provider may report; sessions report any other value as ai_failed. */
const PROVIDER_ERROR_CODES = Object.freeze(["ai_initialization_failed", "ai_timeout"] as const);

type AIProviderErrorCode = (typeof PROVIDER_ERROR_CODES)[number];

/**
 * Structured failure thrown by a custom AI calculation. Sessions expose its
 * code/message as serializable error data and enter the error phase.
 * Sessions recognize it by its `name` and `code`, so an error created by
 * another copy of t3core (the CommonJS and ES module builds, or a second
 * installed version) keeps its code. A code other than ai_initialization_failed
 * or ai_timeout is reported as ai_failed.
 * Time budgets belong to the provider; the core does not set a timeout.
 * @example
 * throw new AIProviderError("ai_timeout", "Search budget exceeded.");
 */
export class AIProviderError extends Error {
  /**
   * Describes a lazy initialization failure or a search timeout.
   * @param code - Failure category to preserve in the session action and snapshot.
   * @param message - Human-readable failure description.
   */
  constructor(
    /** Serializable initialization or timeout category. */
    readonly code: AIProviderErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AIProviderError";
  }
}

/**
 * Reads the code of a provider failure. `instanceof` alone misses errors from
 * another copy of t3core, so any object named AIProviderError is accepted.
 * @returns The provider code, or null for other values and unsupported codes.
 */
export function readProviderErrorCode(value: unknown): AIProviderErrorCode | null {
  if (typeof value !== "object" || value === null) return null;
  const named = value instanceof AIProviderError || ("name" in value && value.name === "AIProviderError");
  if (!named || !("code" in value)) return null;
  const code = value.code;
  return PROVIDER_ERROR_CODES.find((allowed) => allowed === code) ?? null;
}

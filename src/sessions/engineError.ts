import type { EngineError } from "./results";

import { MoveStrategyError } from "@/ai";
import { readProviderErrorCode } from "@/ai/providers/AIProviderError";

const DEFAULT_MESSAGE = "AI strategy failed.";

/** A nonempty description of any thrown value, including errors from another realm. */
function describeFailure(cause: unknown): string {
  if (typeof cause === "string" && cause.trim() !== "") return cause;
  if (typeof cause === "object" && cause !== null && "message" in cause &&
      typeof cause.message === "string" && cause.message.trim() !== "") {
    return cause.message;
  }
  return DEFAULT_MESSAGE;
}

/**
 * Converts a failed AI calculation into frozen, serializable error data.
 * Provider codes are validated; unknown failures become ai_failed.
 */
export function toEngineError(cause: unknown): EngineError {
  const code = readProviderErrorCode(cause) ??
    (cause instanceof MoveStrategyError && cause.code === "illegal_move" ? "illegal_ai_move" : "ai_failed");
  return Object.freeze({ code, message: describeFailure(cause) });
}

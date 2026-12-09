/** Runtime lists of session modes, phases and refusal reasons, for validating external input. */
import type { RejectionReason } from "./results";
import type { SessionMode, SessionSnapshot } from "./state/types";

/** Session lifecycle phase reported by `snapshot.phase`; each mode reports a subset. */
export type SessionPhase = SessionSnapshot["phase"];

/** Every play mode accepted by the constructor. Frozen; contract tests keep it in sync with SessionMode. */
export const SESSION_MODES = Object.freeze([
  "pvp",
  "singleplayer",
  "aivsai",
] as const satisfies readonly SessionMode[]);

/** Every session phase, in lifecycle order. Frozen; contract tests keep it in sync with SessionPhase. */
export const SESSION_PHASES = Object.freeze([
  "idle",
  "human-turn",
  "ai-ready",
  "ai-thinking",
  "paused",
  "finished",
  "error",
  "disposed",
] as const satisfies readonly SessionPhase[]);

/** Every action refusal reason. Frozen; contract tests keep it in sync with RejectionReason. */
export const REJECTION_REASONS = Object.freeze([
  "not_started",
  "paused",
  "game_finished",
  "busy",
  "illegal_move",
  "invalid_index",
  "already_selected",
  "no_history",
  "invalid_undo_target",
  "session_error",
  "disposed",
] as const satisfies readonly RejectionReason[]);

const modes: ReadonlySet<string> = new Set(SESSION_MODES);
const phases: ReadonlySet<string> = new Set(SESSION_PHASES);
const reasons: ReadonlySet<string> = new Set(REJECTION_REASONS);

/**
 * Checks untrusted data, such as a menu selection, saved settings or a CLI
 * flag, for a play mode. `getCapabilities().modes` lists the modes a variant supports.
 * @param value - Any value.
 * @returns Whether `value` is one of {@link SESSION_MODES}.
 */
export function isSessionMode(value: unknown): value is SessionMode {
  return typeof value === "string" && modes.has(value);
}

/**
 * Checks untrusted data, such as saved state or route parameters, for a session phase.
 * @param value - Any value.
 * @returns Whether `value` is one of {@link SESSION_PHASES}.
 */
export function isSessionPhase(value: unknown): value is SessionPhase {
  return typeof value === "string" && phases.has(value);
}

/**
 * Checks untrusted data for an action refusal reason.
 * @param value - Any value.
 * @returns Whether `value` is one of {@link REJECTION_REASONS}.
 */
export function isRejectionReason(value: unknown): value is RejectionReason {
  return typeof value === "string" && reasons.has(value);
}

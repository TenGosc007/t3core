import type { TicTacToeOptions } from "./options";
import type { AIProvider } from "@/ai/providers/types";
import type { GameSettings } from "@/sessions/state/types";

import { isPlayerSymbol } from "@/game/constants";

type Options = TicTacToeOptions<readonly AIProvider[]>;

const COMMON_KEYS = ["mode", "variant", "aiProviders", "undo", "pause", "timing", "initialMoves"] as const;
/** Fields typed as optional `never` in other modes, so TypeScript allows undefined. */
const MODE_KEYS: readonly string[] = ["humanSymbol", "localSymbol", "ai", "aiPlayers"];

/** Guard JavaScript callers as well as declarations; unknown options are errors. */
export function validateOptions(options: Options): void {
  if (typeof options !== "object" || options === null || Array.isArray(options)) {
    throw new TypeError("Game options must be an object.");
  }
  const allowed: readonly string[] = [...COMMON_KEYS, ...validateModeOptions(options)];
  for (const [key, value] of Object.entries(options)) {
    if (allowed.includes(key)) continue;
    // Another mode's field set to undefined is treated as omitted.
    if (value === undefined && MODE_KEYS.includes(key)) continue;
    throw new TypeError("Unsupported game option: " + key);
  }
  if (options.variant !== undefined && typeof options.variant !== "string") {
    throw new TypeError("Variant must be a string identifier.");
  }
  if (options.aiProviders !== undefined && !Array.isArray(options.aiProviders)) {
    throw new TypeError("aiProviders must be an array.");
  }
  validateInitialMoves(options.initialMoves, resolveSettings(options));
}

/** Check the shape of the list and its settings; buildSession checks each move against the rules. */
function validateInitialMoves(moves: unknown, { timing }: GameSettings): void {
  if (moves === undefined) return;
  if (!Array.isArray(moves)) {
    throw new TypeError("initialMoves must be an array of { player, position } moves.");
  }
  if (timing) {
    throw new TypeError("Option initialMoves requires timing: false, because the time of those moves is unknown.");
  }
}

/** Read a boolean option; undefined means the default. */
function readFlag(options: Options, key: "undo" | "pause" | "timing", fallback: boolean): boolean {
  const value: unknown = options[key];
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") throw new TypeError("Option " + key + " must be a boolean.");
  return value;
}

/**
 * The undo, pause and timing options with their defaults, frozen. Timing
 * requires a game that can be neither undone nor paused; a remote game never can.
 */
export function resolveSettings(options: Options): GameSettings {
  const remote = options.mode === "remote";
  const settings = {
    undo: readFlag(options, "undo", !remote),
    pause: readFlag(options, "pause", !remote),
    timing: readFlag(options, "timing", false),
  };
  if (settings.timing && (settings.undo || settings.pause)) {
    throw new TypeError("Option timing requires undo: false and pause: false.");
  }
  if (remote && (settings.undo || settings.pause)) {
    throw new TypeError("A remote game supports neither undo nor pause.");
  }
  return Object.freeze(settings);
}

/**
 * Guard the options of a static discovery query for JavaScript callers:
 * a plain object with only the allowed keys and, when present, an aiProviders array.
 */
export function validateQueryOptions(options: unknown, query: string, keys: readonly string[]): void {
  if (typeof options !== "object" || options === null || Array.isArray(options)) {
    throw new TypeError(query + " options must be an object.");
  }
  for (const key of Object.keys(options)) {
    if (!keys.includes(key)) throw new TypeError("Unsupported " + query.toLowerCase() + " option: " + key);
  }
  if ("aiProviders" in options && options.aiProviders !== undefined && !Array.isArray(options.aiProviders)) {
    throw new TypeError("aiProviders must be an array.");
  }
}

/** Validate mode-specific fields and return the extra keys that mode allows. */
function validateModeOptions(options: Options): readonly string[] {
  const mode: unknown = options.mode;
  if (typeof mode !== "string") throw new TypeError("Mode must be a string identifier.");
  switch (options.mode) {
    case "pvp":
      return [];
    case "singleplayer":
      if (options.humanSymbol !== undefined) validateSymbol(options.humanSymbol, "Human");
      return ["humanSymbol", "ai"];
    case "aivsai": {
      // Omitted players use the defaults; holes and undefined slots would otherwise
      // fall back to the default engine silently.
      const players: unknown = options.aiPlayers;
      if (players === undefined) return ["aiPlayers"];
      if (!Array.isArray(players) || players.length !== 2 ||
          players[0] === undefined || players[1] === undefined) {
        throw new TypeError("AI-vs-AI requires two player configurations.");
      }
      return ["aiPlayers"];
    }
    case "remote":
      validateSymbol(options.localSymbol, "Local");
      return ["localSymbol"];
    default:
      throw new RangeError("Unsupported game mode: " + mode);
  }
}

/** The symbol of a human or local player: a string that is O or X. */
function validateSymbol(symbol: unknown, player: "Human" | "Local"): void {
  if (typeof symbol !== "string") throw new TypeError(player + " symbol must be a string.");
  if (!isPlayerSymbol(symbol)) {
    throw new RangeError("Unsupported " + player.toLowerCase() + " symbol: " + symbol + ". Use O or X.");
  }
}

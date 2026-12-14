import type { PlayerSymbols } from "@/game/types/Symbol.types";

import { PLAYER_SYMBOLS } from "@/game/constants";

/** Default player symbols in turn order, `['O', 'X']`: the same list that validates external input. */
export const DEFAULT_GAME_SYMBOLS: PlayerSymbols = PLAYER_SYMBOLS;

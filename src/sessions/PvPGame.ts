import type { SessionOptions } from "./BaseSession";
import type { GameSession } from "./types";
import type { Game } from "@/game/Game";

import { TwoPlayerSession } from "./TwoPlayerSession";

/** Local two-player orchestration; rules and state mutations belong to Game. */
export class PvPGame extends TwoPlayerSession implements GameSession {
  constructor(options: { game: Game } & SessionOptions) {
    super(options.game, { mode: "pvp", humanSymbol: null, localSymbol: null }, [], options);
  }
}

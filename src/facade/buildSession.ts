import type { AivsAiOptions, SinglePlayerOptions, TicTacToeOptions } from "./options";
import type { AIProvider, AIStrategy } from "@/ai/providers/types";
import type { GameSettings } from "@/sessions/state/types";

import { disposeStrategies } from "@/ai/providers/disposeStrategies";
import { ProviderMoveStrategy } from "@/ai/providers/ProviderMoveStrategy";
import { otherSymbol } from "@/game/constants";
import { Game } from "@/game/Game";
import { checkMoves } from "@/game/replayBoard";
import { AIGame } from "@/sessions/AIGame";
import { PvPGame } from "@/sessions/PvPGame";
import { RemoteGame } from "@/sessions/RemoteGame";
import { reportUncaught } from "@/sessions/reportUncaught";
import { SinglePlayerGame } from "@/sessions/SinglePlayerGame";

import { ProviderCatalog } from "./catalog/ProviderCatalog";
import { resolveSettings, validateOptions } from "./validateOptions";

/** The session of each mode. */
export type FacadeSession = PvPGame | SinglePlayerGame | AIGame | RemoteGame;

export function buildSession(options: TicTacToeOptions<readonly AIProvider[]>): FacadeSession {
  validateOptions(options);
  const settings = resolveSettings(options);
  const catalog = new ProviderCatalog(options.variant, options.aiProviders);
  const game = new Game({ variant: options.variant });
  // Before any AI is created, so an invalid list leaves nothing to dispose.
  if (options.initialMoves !== undefined) {
    for (const { position } of checkMoves(game.variant, options.initialMoves)) game.savePlayerMove(position);
  }
  switch (options.mode) {
    case "pvp": return new PvPGame({ game, settings, players: Object.freeze({ O: null, X: null }) });
    case "remote": return new RemoteGame({ game, settings, localSymbol: options.localSymbol });
    default: return buildAISession(options, { game, settings, catalog });
  }
}

/** Creates the AI players of a mode, and disposes of them when a later step fails. */
function buildAISession(
  options: SinglePlayerOptions<readonly AIProvider[]> | AivsAiOptions<readonly AIProvider[]>,
  { game, settings, catalog }: { game: Game; settings: GameSettings; catalog: ProviderCatalog },
): SinglePlayerGame | AIGame {
  const players = options.mode === "singleplayer"
    ? [catalog.prepare(options.ai)]
    : (options.aiPlayers ?? [{}, {}]).map((player) => catalog.prepare(player));
  const created: AIStrategy[] = [];
  const createPlayer = (index: number) => {
    const player = players[index];
    if (!player) throw new Error("Missing AI player factory.");
    const strategy = player.create();
    if (created.includes(strategy)) throw new TypeError("An AI factory must create a private strategy for each player.");
    if (strategy && typeof strategy.dispose === "function") created.push(strategy);
    if (!strategy || typeof strategy.calculateMove !== "function" || typeof strategy.dispose !== "function") {
      throw new TypeError("An AI factory must return a strategy with calculateMove and dispose.");
    }
    return new ProviderMoveStrategy(strategy, game.variant, game.rules);
  };
  try {
    const first = createPlayer(0);
    const [summary, secondSummary] = players.map((player) => player.summary);
    if (!summary) throw new Error("Missing AI player summary.");
    if (options.mode === "singleplayer") {
      const humanSymbol = options.humanSymbol ?? "O";
      const players = Object.freeze(humanSymbol === "O" ? { O: null, X: summary } : { O: summary, X: null });
      return new SinglePlayerGame({
        game, strategy: first, humanSymbol, aiSymbol: otherSymbol(humanSymbol), settings, players,
      });
    }
    if (!secondSummary) throw new Error("Missing AI player summary.");
    return new AIGame({
      game, strategies: [first, createPlayer(1)], settings, players: Object.freeze({ O: summary, X: secondSummary }),
    });
  } catch (error) {
    // Throw the construction failure; report cleanup failures separately.
    for (const failure of disposeStrategies(created)) reportUncaught(failure);
    throw error;
  }
}

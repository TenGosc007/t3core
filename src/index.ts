/** Framework-independent game facade, provider failure contract, game summary, board replay and runtime enumerations. */
export { TicTacToe } from "./facade/TicTacToe";
export { summarizeGame } from "./sessions/summary";
export { replayBoard, replayPosition } from "./game/replayBoard";
export type { ReplayedPosition } from "./game/replayBoard";
export type { GameSummary, PlayerSummary } from "./sessions/summary";
export { AIProviderError } from "./ai/providers/AIProviderError";
export {
  SESSION_MODES, SESSION_PHASES, REJECTION_REASONS, ENGINE_ERROR_CODES,
  isSessionMode, isSessionPhase, isRejectionReason, isEngineErrorCode,
} from "./sessions/constants";
export {
  DRAW_REASONS, FORFEIT_REASONS, PLAYER_SYMBOLS, VARIANT_IDS, WIN_REASONS,
  isDrawReason, isForfeitReason, isPlayerSymbol, isVariantId, isWinReason,
} from "./game/constants";
export type { SessionPhase } from "./sessions/constants";
export { AI_DIFFICULTIES, isAIDifficulty } from "./ai/difficulty";
export type { AIDifficulty } from "./ai/difficulty";
export { AI_ENGINE_IDS, isAIEngineId } from "./ai/providers/players";
export type { AIEngineId } from "./ai/providers/players";
export type { AlphaBetaCustomOptions } from "./ai/engines/alphabeta/config";
export type { MCTSCustomOptions } from "./ai/engines/mcts/config";

export type {
  AIConfig, TicTacToeOptions, PvpOptions, SinglePlayerOptions, AivsAiOptions, HumanOptions, RemoteOptions,
  GameSettingsOptions,
} from "./facade/options";
export type {
  TicTacToeConstructor, PvPInstance, SinglePlayerInstance, AivsAiInstance, HumanInstance, RemoteInstance,
} from "./facade/types";
export type {
  BoardField, BoardSnapshot, GameMove, PlayerSymbol, VariantId, VariantDescriptor,
  SmallBoardResult, UltimateState, VanishingState,
  GameStatus, RunningGameStatus, FinishedGameStatus, DrawReason, ForfeitReason, WinReason,
} from "./game/contracts";
export type {
  SessionSnapshot, SnapshotFor, SessionMode, GameSettings, AIPlayerSummary, AIPlayerConfiguration, GamePlayers,
  GameTiming,
} from "./sessions/state/types";
export type {
  ActionResult, PlayMoveResult, ReceiveMoveResult, StartResult, StepResult, RunResult,
  RestartResult, StopResult, ForfeitResult, AgreeDrawResult, UndoResult, UndoToResult, EngineError, EngineErrorCode, RejectionReason,
} from "./sessions/results";
export type { GameSessionEvent, GameSessionEventType, GameSessionEventPayload, RunOptions } from "./sessions/types";
export type {
  AIProvider, AIStrategy, AIInput, AIRequest, AIEngineMetadata, AIParameterSpec, AICustomParameters,
} from "./ai/providers/types";
export type {
  GameCapabilities, CapabilitiesOptions, AIEngineCapabilities, SelectableVariant, VariantsOptions,
} from "./facade/catalog/types";
export type { GameRules } from "./strategies/strategies.types";

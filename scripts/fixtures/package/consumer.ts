import type {
  AIConfig,
  AIDifficulty,
  AIPlayerConfiguration,
  AIProvider,
  AIRequest,
  AivsAiInstance,
  AlphaBetaCustomOptions,
  BoardSnapshot,
  GameCapabilities,
  GameMove,
  GameSettingsOptions,
  GameSummary,
  GameTiming,
  HumanInstance,
  HumanOptions,
  MCTSCustomOptions,
  PlayerSymbol,
  PvPInstance,
  ReplayedPosition,
  RestartResult,
  RunOptions,
  SelectableVariant,
  SessionSnapshot,
  SnapshotFor,
  StopResult,
  TicTacToeOptions,
  UndoResult,
  UndoToResult,
  ReceiveMoveResult,
  RemoteInstance,
  ForfeitResult,
  VariantDescriptor,
  VariantId,
} from "t3core";

import * as core from "t3core";
import {
  AIProviderError, AI_DIFFICULTIES, ENGINE_ERROR_CODES, SESSION_PHASES, TicTacToe, VARIANT_IDS,
  isAIDifficulty, isEngineErrorCode, isPlayerSymbol, isRejectionReason, isSessionMode, isSessionPhase, isVariantId,
  replayBoard, replayPosition, summarizeGame,
} from "t3core";
import { type RustEngineId, isRustEngineId, rustEngines } from "t3core/rust";

let providerFactories = 0;
let providerDisposals = 0;
let observedSignal: AbortSignal | undefined;
const choiceProvider: AIProvider<"choice", { prefer: "first" | "last" }> = {
  id: "choice", version: "1.0.0", supportedVariants: ["classic-3x3"],
  difficulties: [], defaultDifficulty: null,
  validateOptions(options) {
    if (typeof options !== "object" || options === null || !("prefer" in options) ||
        (options.prefer !== "first" && options.prefer !== "last")) {
      throw new TypeError("Expected prefer: first or last");
    }
    return { prefer: options.prefer };
  },
  create({ prefer }) {
    providerFactories++;
    return {
      async calculateMove(input, request: AIRequest) {
        observedSignal = request.signal;
        const board: BoardSnapshot = input.board;
        const symbol: PlayerSymbol = input.aiSymbol;
        const moves = input.rules.getLegalMoves(board, symbol, input.lastMove);
        const index = prefer === "first" ? moves[0] : moves[moves.length - 1];
        if (index === undefined) throw new Error("No legal moves");
        return index;
      },
      dispose() { providerDisposals++; },
    };
  },
};

async function verifyConsumer() {
  if (Object.keys(core).sort().join() !==
      "AIProviderError,AI_DIFFICULTIES,AI_ENGINE_IDS,DRAW_REASONS,ENGINE_ERROR_CODES,FORFEIT_REASONS,PLAYER_SYMBOLS,REJECTION_REASONS,SESSION_MODES,SESSION_PHASES," +
      "TicTacToe,VARIANT_IDS,WIN_REASONS,isAIDifficulty,isAIEngineId,isDrawReason,isEngineErrorCode,isForfeitReason,isPlayerSymbol,isRejectionReason,isSessionMode," +
      "isSessionPhase,isVariantId,isWinReason,replayBoard,replayPosition,summarizeGame") {
    throw new Error("The runtime public API contains unexpected exports");
  }
  const ranked: GameSettingsOptions = { undo: false, pause: false, timing: true };
  const timed = new TicTacToe({ mode: "pvp", ...ranked });
  await timed.start();
  const turnElapsed: number | null = timed.getTurnElapsedMs();
  const untimed = new TicTacToe({ mode: "pvp" });
  if (turnElapsed === null || turnElapsed < 0 || untimed.getTurnElapsedMs() !== null) {
    throw new Error("Turn time does not work");
  }
  untimed.dispose();
  for (const move of [0, 3, 1, 4, 2]) await timed.playMove(move);
  const timing: GameTiming | null = timed.snapshot.timing;
  const summary: GameSummary | null = summarizeGame(timed.getSnapshot());
  if (timed.undo().status !== "rejected" || timed.stop().status !== "rejected" || timing === null ||
      summary?.winner !== "O" || summary.gameTimeMs !== timing.gameTimeMs || summary.players.O.cells.join() !== "0,1,2") {
    throw new Error("Game settings, timing or the game summary do not work");
  }
  const finalState = timed.getSnapshot();
  const replayed: BoardSnapshot = replayBoard(finalState.variant, finalState.moves.slice(0, 3));
  if (!Object.isFrozen(replayed) || replayed.join() !== "O,O,3,X,5,6,7,8,9" ||
      replayBoard("classic-3x3", finalState.moves).join() !== timed.board.join()) {
    throw new Error("Board replay does not work");
  }
  const position: ReplayedPosition = replayPosition("ultimate-9x9", [{ player: "O", position: 10 }]);
  if (position.ultimate?.activeBoard !== 4 || position.currentPlayer !== "X" || position.vanishing !== null) {
    throw new Error("Position replay does not work");
  }
  timed.dispose();
  if (!Object.isFrozen(SESSION_PHASES) || !isSessionPhase("human-turn") || isSessionPhase("turn") ||
      !isRejectionReason("invalid_undo_target") || !Object.isFrozen(ENGINE_ERROR_CODES) ||
      !isEngineErrorCode("ai_timeout") || isEngineErrorCode("timeout")) {
    throw new Error("Runtime enumerations or guards are broken");
  }
  const selected: unknown = "expert";
  if (!Object.isFrozen(AI_DIFFICULTIES) || !isAIDifficulty(selected)) {
    throw new Error("Difficulty enumeration or guard is broken");
  }
  const difficulty: AIDifficulty = selected;
  const mode: unknown = "singleplayer";
  const variant: unknown = VARIANT_IDS[0];
  const humanSymbol: unknown = "X";
  if (!isSessionMode(mode) || mode !== "singleplayer" || !isVariantId(variant) || !isPlayerSymbol(humanSymbol)) {
    throw new Error("Setup guards are broken");
  }
  new TicTacToe({ mode, variant, humanSymbol, ai: { engine: "alphabeta", difficulty } }).dispose();
  const knobs: AlphaBetaCustomOptions = { maxDepth: 3 };
  const tuned: AIConfig = { difficulty: "custom", custom: knobs, seed: 1 };
  new TicTacToe({ mode, variant, humanSymbol, ai: tuned }).dispose();
  const simulations: MCTSCustomOptions = { iterations: 50, exploration: 1 };
  new TicTacToe({ mode, variant, ai: { engine: "mcts", difficulty: "custom", custom: simulations, seed: 1 } }).dispose();
  const variants: readonly SelectableVariant[] = TicTacToe.getVariants({ mode, aiProviders: [choiceProvider] });
  const [listed] = variants;
  if (listed === undefined || !Object.isFrozen(variants) || providerFactories !== 0) {
    throw new Error("Variant discovery must list frozen descriptors without creating an engine");
  }
  const listedVariant: VariantId = listed.id;
  const demo: AivsAiInstance = new TicTacToe({ mode: "aivsai", variant: listedVariant });
  const pacing: RunOptions = { moveDelayMs: 1 };
  const paced = await demo.run(pacing);
  if (paced.status !== "success" || demo.snapshot.phase !== "finished") {
    throw new Error("A paced AI-vs-AI run must reach a terminal result");
  }
  demo.dispose();
  const large: AivsAiInstance = new TicTacToe({ mode: "aivsai", variant: "five-in-row-7x7" });
  const drawRule: VariantDescriptor["drawRule"] = large.snapshot.variant.drawRule;
  const largeResult = await large.run();
  if (drawRule !== "no-winnable-line" || large.snapshot.board.length !== 49 || largeResult.status !== "success") {
    throw new Error("The 7x7 variant must play to a terminal result with early draws");
  }
  large.dispose();
  const capabilities: GameCapabilities = TicTacToe.getCapabilities({ aiProviders: [choiceProvider] });
  if (providerFactories !== 0 || !Object.isFrozen(capabilities.aiEngines) ||
      !capabilities.aiEngines.some((engine) => engine.id === "choice" && !engine.acceptsSeed) ||
      capabilities.aiEngines.find((engine) => engine.id === "alphabeta")?.customParameters?.maxDepth?.max !== 9) {
    throw new Error("Capabilities must expose metadata without creating an engine");
  }
  const custom = new TicTacToe({
    mode: "singleplayer", humanSymbol: "X", aiProviders: [choiceProvider],
    ai: { engine: "choice", prefer: "last" },
  });
  if ((await custom.start()).status !== "success" || custom.board[8] !== "O" ||
      observedSignal === undefined || observedSignal.aborted) {
    throw new Error("Typed custom provider or rule input does not work");
  }
  const customSeat = custom.snapshot.players.O;
  const providerId: string | undefined = customSeat?.engine === "external" ? customSeat.provider : undefined;
  if (providerId !== "choice") throw new Error("An external player must name its provider");
  custom.dispose();
  custom.dispose();
  if (providerDisposals !== 1) throw new Error("Provider resources must be disposed once");

  const rustId: unknown = "alphabeta-rust";
  if (!isRustEngineId(rustId)) throw new Error("The Rust engine guard is broken");
  const rustEngine: RustEngineId = rustId;
  const rust = new TicTacToe({
    mode: "aivsai", aiProviders: rustEngines,
    aiPlayers: [{ engine: rustEngine, difficulty: "expert" }, { engine: "alphabeta", difficulty: "expert" }],
  });
  const rustSeat = rust.snapshot.players.O;
  const rustSettings: AIPlayerConfiguration | undefined =
    rustSeat?.engine === "external" ? rustSeat.configuration : undefined;
  if (rustSettings?.difficulty !== "expert") throw new Error("An external player must report its difficulty");
  const rustResult = await rust.run();
  if (rustResult.status !== "success" || rustResult.value.status !== "draw" ||
      !TicTacToe.getCapabilities({ aiProviders: rustEngines }).aiEngines.some((engine) => engine.implementation === "rust")) {
    throw new Error("The Rust engine does not play");
  }
  rust.dispose();

  const pvp: PvPInstance = new TicTacToe({ mode: "pvp" });
  const { getSnapshot, subscribe } = pvp;
  const initial: SnapshotFor<"pvp"> = getSnapshot();
  const states: SessionSnapshot[] = [];
  const unsubscribe = subscribe(() => states.push(getSnapshot()));
  await pvp.start();
  if (getSnapshot().phase !== "human-turn" || getSnapshot().board !== initial.board) {
    throw new Error("Session phase or reference stability is broken");
  }
  const moved = await pvp.playMove(4);
  if (moved.status !== "success" || pvp.board[4] !== "O" || states.length !== 2 ||
      getSnapshot() !== pvp.snapshot || !Object.isFrozen(pvp.snapshot.legalMoves)) {
    throw new Error("Gameplay, observation or immutability is broken");
  }
  unsubscribe();
  unsubscribe();
  const restarted: RestartResult = await pvp.restart();
  const stopped: StopResult = pvp.stop();
  const undone: UndoResult = pvp.undo();
  if (restarted.status !== "success" || stopped.status !== "success" ||
      undone.status !== "rejected" || undone.reason !== "no_history" || states.length !== 2) {
    throw new Error("Lifecycle results or subscription cleanup are broken");
  }
  pvp.dispose();
  if ("reset" in pvp) throw new Error("The transitional reset method must be absent");

  const humanOptions: HumanOptions = { mode: "pvp" };
  const human: HumanInstance = new TicTacToe(humanOptions);
  await human.start();
  for (const move of [0, 3, 1, 4, 2]) await human.playMove(move);
  const won = human.snapshot.gameStatus;
  const moves: readonly GameMove[] = human.snapshot.moves;
  if (won.status !== "win" || won.lines.length !== 1 || won.lines[0]?.join() !== "0,1,2" ||
      moves.length !== 5 || moves[4]?.position !== 2 || !Object.isFrozen(moves)) {
    throw new Error("Move history or winning lines are broken");
  }
  const resumed: PvPInstance = new TicTacToe({ mode: "pvp", initialMoves: moves.slice(0, 4) });
  await resumed.start();
  await resumed.playMove(2);
  if (resumed.snapshot.gameStatus.status !== "win" || resumed.movesCount !== 5) throw new Error("initialMoves are broken");
  resumed.dispose();
  const online: RemoteInstance = new TicTacToe({ mode: "remote", localSymbol: "X" });
  await online.start();
  const received: ReceiveMoveResult = await online.receiveMove(4, 1);
  const repeated = await online.receiveMove(4, 1);
  if (received.status !== "success" || repeated.status !== "rejected" || repeated.reason !== "duplicate_move" ||
      online.snapshot.phase !== "human-turn" || "restart" in online) {
    throw new Error("Remote play is broken");
  }
  online.dispose();
  const jumped: UndoToResult = human.undoTo(1);
  if (jumped.status !== "success" || human.movesCount !== 1 || human.snapshot.undoTargets.join() !== "0" ||
      human.undoTo(3).status !== "rejected") {
    throw new Error("undoTo or undo targets are broken");
  }
  const forfeited: ForfeitResult = human.forfeit("X", "timeout");
  const lost = human.snapshot.gameStatus;
  if (forfeited.status !== "success" || lost.status !== "win" || lost.winner !== "O" || lost.reason !== "timeout" ||
      lost.lines.length !== 0 || summarizeGame(human.getSnapshot())?.endReason !== "timeout") {
    throw new Error("Forfeits are broken");
  }
  human.dispose();

  const ai = new TicTacToe({
    mode: "aivsai",
    aiPlayers: [{ engine: "alphabeta", difficulty: "hard", seed: 1 }, { engine: "random", seed: 2 }],
  });
  const completed = await ai.run();
  if (completed.status !== "success" || completed.value.status !== ai.gameStatus.status) {
    throw new Error("AI-vs-AI must return its terminal result");
  }
  if (ai.undo().status !== "success" || ai.snapshot.phase !== "ai-ready") {
    throw new Error("AI undo must stop at a ready position");
  }
  ai.dispose();
  if ((await ai.run()).status !== "rejected") throw new Error("Disposed session accepted work");

  const failingProvider: AIProvider<"failing"> = {
    ...choiceProvider, id: "failing", validateOptions: () => ({}),
    create: () => ({
      async calculateMove() { throw new AIProviderError("ai_initialization_failed", "Initialization failed"); },
      dispose() {},
    }),
  };
  const failing = new TicTacToe({
    mode: "singleplayer", humanSymbol: "X", aiProviders: [failingProvider], ai: { engine: "failing" },
  });
  const failed = await failing.start();
  if (failed.status !== "error" || failed.error.code !== "ai_initialization_failed" || failing.snapshot.phase !== "error") {
    throw new Error("Provider failures must become serializable action results");
  }
  failing.dispose();
}

// Checked by tsc, never executed.
export function checkInvalidCalls() {
  const pvp = new TicTacToe({ mode: "pvp" });
  const state = pvp.getSnapshot();
  // A runtime-selected mode yields the instance union; narrow it by mode.
  const createGame = (options: TicTacToeOptions) => new TicTacToe(options);
  const selected = createGame({ mode: "pvp", ai: undefined });
  if (selected.mode === "pvp") void selected.playMove(0);
  // An explicit undefined difficulty is accepted like an omitted one.
  new TicTacToe({ mode: "singleplayer", ai: { engine: "random" } });
  new TicTacToe({ mode: "singleplayer", ai: { engine: "random", difficulty: undefined } });
  // Caller input may omit fields that the provider normalizes with defaults.
  type Deep = AIProvider<"deep", { depth: number }, { depth?: number }>;
  const deepDefault: AIConfig<readonly [Deep]> = { engine: "deep" };
  // @ts-expect-error Caller input fields keep their declared types.
  const deepInvalid: AIConfig<readonly [Deep]> = { engine: "deep", depth: "3" };
  void deepDefault;
  void deepInvalid;
  // @ts-expect-error Provider options are tied to the registered engine identifier.
  new TicTacToe({ mode: "singleplayer", aiProviders: [choiceProvider], ai: { engine: "choice", prefer: 12 } });
  // @ts-expect-error Custom engines must be registered for this instance.
  new TicTacToe({ mode: "singleplayer", ai: { engine: "choice", prefer: "last" } });
  // @ts-expect-error The Rust engine takes the options of alphabeta, not those of mcts.
  new TicTacToe({ mode: "singleplayer", aiProviders: rustEngines, ai: { engine: "alphabeta-rust", difficulty: "custom", custom: { iterations: 5 } } });
  // @ts-expect-error The random engine has no difficulty setting.
  new TicTacToe({ mode: "singleplayer", ai: { engine: "random", difficulty: "hard" } });
  // @ts-expect-error The symbol set is closed.
  const invalidSymbol: PlayerSymbol = "Y";
  void invalidSymbol;
  // @ts-expect-error Board cells also use the closed symbol set.
  const invalidBoard: BoardSnapshot = ["Y"];
  void invalidBoard;
  // @ts-expect-error Snapshots and nested arrays are immutable.
  state.legalMoves.push(4);
  // @ts-expect-error Status is immutable.
  state.gameStatus.status = "draw";
  // @ts-expect-error Variant metadata is immutable.
  state.variant.rows = 3;
  // @ts-expect-error PvP cannot have an AI phase.
  const impossible: SnapshotFor<"pvp">["phase"] = "ai-thinking";
  void impossible;
  // @ts-expect-error Reset has been replaced by restart.
  pvp.reset();
  // @ts-expect-error Internal classes are no longer public exports.
  void core.Game;
  // @ts-expect-error Internal search functions are no longer public exports.
  void core.getBestMove;
  // @ts-expect-error Internal session constructors are no longer public exports.
  void core.SinglePlayerGame;
  // @ts-expect-error PvP exposes human input, not AI stepping.
  pvp.step();
  const humanGame = new TicTacToe(Math.random() > 0.5 ? { mode: "pvp" } : { mode: "singleplayer" });
  void humanGame.playMove(0);
  // @ts-expect-error A human instance has no AI-vs-AI stepping.
  void humanGame.run();
  // @ts-expect-error Move history is immutable.
  state.moves.push({ player: "O", position: 0 });
  // @ts-expect-error Board indices must be numeric.
  pvp.playMove("4");
  // @ts-expect-error Timing requires undo and pause to be disabled.
  new TicTacToe({ mode: "pvp", timing: true });
  // @ts-expect-error The game summary is immutable.
  void summarizeGame(state)?.players.O.cells.push(4);
  // @ts-expect-error AI-vs-AI players, when given, need both configurations.
  new TicTacToe({ mode: "aivsai", aiPlayers: [{}] });
  const ai = new TicTacToe({ mode: "aivsai", aiPlayers: [{}, {}] });
  void ai.run().then((result) => {
    if (result.status === "success") {
      // @ts-expect-error A successful run cannot contain a running game result.
      const running: "running" = result.value.status;
      void running;
    }
  });
}

void verifyConsumer().catch((error) => { throw error; });

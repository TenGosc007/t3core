/** Immutable session state shared by runtime sessions and the facade. */
import type { EngineError } from "../results";
import type { AIPlayerSummary } from "@/ai/providers/players";
import type {
  BoardSnapshot,
  FinishedGameStatus,
  GameMove,
  GameStatus,
  PlayerSymbol,
  RunningGameStatus,
  UltimateState,
  VanishingState,
  VariantDescriptor,
} from "@/game/contracts";

export type { AIPlayerConfiguration, AIPlayerSummary } from "@/ai/providers/players";

/** Mode, the human symbol in singleplayer and the local symbol in a remote game; otherwise null. */
export type SessionIdentity =
  | {
    /** Local human-vs-human play. */
    readonly mode: "pvp";
    /** No single human symbol is assigned in PvP. */
    readonly humanSymbol: null;
    /** Only a remote game has a local symbol. */
    readonly localSymbol: null
  }
  | {
    /** One human against one AI engine. */
    readonly mode: "singleplayer";
    /** Human-controlled symbol; the AI controls the other O/X symbol. */
    readonly humanSymbol: PlayerSymbol;
    /** Only a remote game has a local symbol. */
    readonly localSymbol: null
  }
  | {
    /** Two AI engines controlled by step() or run(). */
    readonly mode: "aivsai";
    /** No human symbol is assigned in AI-vs-AI. */
    readonly humanSymbol: null;
    /** Only a remote game has a local symbol. */
    readonly localSymbol: null
  }
  | {
    /** One side of a game between two people on different devices. */
    readonly mode: "remote";
    /** Both players are human; localSymbol tells which one plays here. */
    readonly humanSymbol: null;
    /** The symbol played on this device; the opponent's moves arrive through receiveMove(). */
    readonly localSymbol: PlayerSymbol
  };

/** Local PvP, human-vs-AI singleplayer, AI-vs-AI autoplay/stepping, or one side of a remote game. */
export type SessionMode = SessionIdentity["mode"];

/**
 * Game options resolved at construction; they never change during a game.
 * Each defaults to the 2.x behavior: undo and pause allowed, no timing. A
 * remote game never allows undo or pause.
 */
export type GameSettings = {
  /** Whether undo() and undoTo() may restore earlier positions. */
  readonly undo: boolean;
  /** Whether stop() may pause the game. */
  readonly pause: boolean;
  /** Whether the session measures the game and each player's move time. */
  readonly timing: boolean;
};

/** The AI configuration of each symbol; null for a human player. */
export type GamePlayers = {
  readonly O: AIPlayerSummary | null;
  readonly X: AIPlayerSummary | null;
};

/**
 * Time measured with the timing option, in milliseconds, up to the latest move
 * or the forfeit or agreed draw that ended the game.
 * After a win or draw it covers the whole game.
 */
export type GameTiming = {
  /**
   * Wall-clock time from the first start(), or step()/run() in AI-vs-AI, to the
   * latest move, forfeit or agreed draw. It includes AI calculations, moveDelayMs pauses and waiting
   * for the next step(). 0 before the first move.
   */
  readonly gameTimeMs: number;
  /**
   * Time each player spent on its moves: a human from the start of its turn to
   * the accepted move, an AI from the request to the engine's answer, without
   * moveDelayMs pauses or waiting for step(). A forfeit or agreed draw adds the unfinished turn
   * to the player whose turn it was.
   */
  readonly playerTimeMs: { readonly O: number; readonly X: number };
};

type HumanIdentity = Exclude<SessionIdentity, { readonly mode: "aivsai" }>;
/** The modes with an AI player. */
export type AIIdentity = Exclude<SessionIdentity, { readonly mode: "pvp" | "remote" }>;

type SnapshotBase = {
  /** Frozen row-major position; numeric labels are empty and O/X are occupied. */
  readonly board: BoardSnapshot;
  /** Frozen dimensions and winning-line metadata for the selected variant. */
  readonly variant: VariantDescriptor;
  /**
   * Small boards of ultimate-9x9: the one to play in and the result of each.
   * Null for every other variant. Keeps its reference until a move, undo or restart.
   */
  readonly ultimate: UltimateState | null;
  /**
   * The cell of each player's symbol that their next move removes, on a variant
   * with a markLimit: `vanishing?.[currentPlayer]` is the one to fade out now.
   * Null for every other variant. Keeps its reference until a move, undo or restart.
   */
  readonly vanishing: VanishingState | null;
  /** O/X symbol to move; O opens each new game. After a win or draw, the player who would move next. */
  readonly currentPlayer: PlayerSymbol;
  /** Number of moves that produced the current position, `moves.length`, including after undo. */
  readonly movesCount: number;
  /**
   * Whether a prior decision can be restored; an AI opening alone is not
   * undoable. Always false when the undo option is false.
   */
  readonly canUndo: boolean;
  /**
   * Frozen moves that produced the current position, oldest first. Undone moves
   * are excluded. The latest move is `moves.at(-1)`;
   * `replayBoard(variant, moves.slice(0, n))` gives the board after n moves,
   * and `replayPosition()` also the small boards and vanishing symbols.
   * Keeps its reference until a move, undo or restart.
   */
  readonly moves: readonly GameMove[];
  /**
   * Frozen `movesCount` values that undoTo() can restore, in ascending order.
   * The last entry is the target of undo(); empty exactly when canUndo is false,
   * and always empty when the undo option is false. Keeps its reference on
   * phase-only changes; disposal replaces it with an empty array.
   */
  readonly undoTargets: readonly number[];
  /** The game options undo, pause and timing; the same frozen object for the whole game. */
  readonly settings: GameSettings;
  /** The AI configuration of each symbol, null for humans; the same frozen object for the whole game. */
  readonly players: GamePlayers;
  /**
   * Measured time with the timing option, otherwise null. A new object only
   * after a move, forfeit, agreed draw or restart; phase changes keep the reference.
   */
  readonly timing: GameTiming | null;
};

type RunningState = {
  /** Position result; phase separately describes the session lifecycle. */
  readonly gameStatus: RunningGameStatus;
  /** Legal zero-based cells for the position; use canPlay to gate human input. */
  readonly legalMoves: readonly number[];
  /** Serializable AI failure, or null when no AI error is retained. */
  readonly error: null;
};

/**
 * Complete frozen render state. Read it through getSnapshot() or snapshot;
 * its reference is stable until a state change. Phase-only updates reuse the
 * board, legalMoves, moves, undoTargets, ultimate and vanishing; disposal
 * replaces undoTargets with an empty array. Narrow phase to determine result/input types.
 * Use canPlay to enable human input, and ai-thinking for an AI progress indicator.
 * The union prevents contradictory phase/result/input states; board legality
 * and turn ownership are also validated at runtime.
 */
export type SessionSnapshot = SnapshotBase & (
  | (SessionIdentity & RunningState & {
    /** Constructed but not started, on an empty board or after the initial moves; nothing has been calculated. */
    readonly phase: "idle";
    /** Whether human input through playMove() is currently enabled. */
    readonly canPlay: false;
  })
  | (HumanIdentity & RunningState & {
    /** Ready for human input through playMove(). */
    readonly phase: "human-turn";
    /** Whether human input through playMove() is currently enabled. */
    readonly canPlay: true;
  })
  | (Extract<SessionIdentity, { readonly mode: "remote" }> & RunningState & {
    /** Waiting for the opponent's move through receiveMove(). */
    readonly phase: "remote-turn";
    /** Whether human input through playMove() is currently enabled. */
    readonly canPlay: false;
  })
  | (Extract<SessionIdentity, { readonly mode: "aivsai" }> & RunningState & {
    /** AI-vs-AI is ready but inactive; call step() or run(). */
    readonly phase: "ai-ready";
    /** Whether human input through playMove() is currently enabled. */
    readonly canPlay: false;
  })
  | (AIIdentity & RunningState & {
    /** An AI operation is active; show progress and disable human input. */
    readonly phase: "ai-thinking";
    /** Whether human input through playMove() is currently enabled. */
    readonly canPlay: false;
  })
  | (SessionIdentity & RunningState & {
    /** Paused; resume with start() in human modes or step()/run() in AI-vs-AI. */
    readonly phase: "paused";
    /** Whether human input through playMove() is currently enabled. */
    readonly canPlay: false;
  })
  | (SessionIdentity & {
    /** A win, by a line or a forfeit, or a draw; restart for a new game or undo when available. */
    readonly phase: "finished";
    /** Position result; phase separately describes the session lifecycle. */
    readonly gameStatus: FinishedGameStatus;
    /** Whether human input through playMove() is currently enabled. */
    readonly canPlay: false;
    /** Legal zero-based cells for the position; use canPlay to gate human input. */
    readonly legalMoves: readonly [];
    /** Serializable AI failure, or null when no AI error is retained. */
    readonly error: null;
  })
  | (AIIdentity & {
    /** AI failure; recover with restart() or a valid undo(). */
    readonly phase: "error";
    /** Position result; phase separately describes the session lifecycle. */
    readonly gameStatus: RunningGameStatus;
    /** Whether human input through playMove() is currently enabled. */
    readonly canPlay: false;
    /** Legal zero-based cells for the position; use canPlay to gate human input. */
    readonly legalMoves: readonly number[];
    /** Serializable AI failure, or null when no AI error is retained. */
    readonly error: EngineError;
  })
  | (SessionIdentity & {
    /** Permanently closed; the last position/result/error remain readable. */
    readonly phase: "disposed";
    /** Position result; phase separately describes the session lifecycle. */
    readonly gameStatus: GameStatus;
    /** Whether human input through playMove() is currently enabled. */
    readonly canPlay: false;
    /** Always false after permanent disposal. */
    readonly canUndo: false;
    /** Always empty after permanent disposal. */
    readonly undoTargets: readonly [];
    /** Legal zero-based cells for the position; use canPlay to gate human input. */
    readonly legalMoves: readonly number[];
    /** Serializable AI failure, or null when no AI error is retained. */
    readonly error: EngineError | null;
  })
);

/** Session snapshot narrowed to a particular game mode. */
export type SnapshotFor<Mode extends SessionMode> = Extract<
  SessionSnapshot,
  { readonly mode: Mode }
>;

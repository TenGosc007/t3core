/** Immutable session state shared by runtime sessions and the facade. */
import type { EngineError } from "../results";
import type { AIDifficulty } from "@/ai/difficulty";
import type {
  BoardSnapshot,
  FinishedGameStatus,
  GameMove,
  GameStatus,
  PlayerSymbol,
  RunningGameStatus,
  VariantDescriptor,
} from "@/game/contracts";

/** Mode and human symbol: O/X in singleplayer, otherwise null. */
export type SessionIdentity =
  | {
    /** Local human-vs-human play. */
    readonly mode: "pvp";
    /** No single human symbol is assigned in PvP. */
    readonly humanSymbol: null
  }
  | {
    /** One human against one AI engine. */
    readonly mode: "singleplayer";
    /** Human-controlled symbol; the AI controls the other O/X symbol. */
    readonly humanSymbol: PlayerSymbol
  }
  | {
    /** Two AI engines controlled by step() or run(). */
    readonly mode: "aivsai";
    /** No human symbol is assigned in AI-vs-AI. */
    readonly humanSymbol: null
  };

/** Local PvP, human-vs-AI singleplayer, or AI-vs-AI autoplay/stepping. */
export type SessionMode = SessionIdentity["mode"];

/**
 * Game options resolved at construction; they never change during a game.
 * Each defaults to the 2.x behavior: undo and pause allowed, no timing.
 */
export type GameSettings = {
  /** Whether undo() and undoTo() may restore earlier positions. */
  readonly undo: boolean;
  /** Whether stop() may pause the game. */
  readonly pause: boolean;
  /** Whether the session measures the game and each player's move time. */
  readonly timing: boolean;
};

/**
 * Configuration of a built-in AI player after defaults are applied, or
 * `engine: "external"` for an engine registered through aiProviders, whose
 * options are not exposed. Plain data: numbers, strings and null.
 */
export type AIPlayerSummary =
  | {
    /** Built-in alpha-beta search. */
    readonly engine: "alphabeta";
    /** Preset, with the default filled in, or custom. */
    readonly difficulty: AIDifficulty | "custom";
    /** Parameters of the custom difficulty, defaults filled in; null for presets. */
    readonly custom: { readonly maxDepth: number; readonly mistakeRate: number } | null;
    /** Seed from the configuration; null when omitted (Math.random). */
    readonly seed: number | null;
  }
  | {
    /** Built-in Monte Carlo tree search. */
    readonly engine: "mcts";
    /** Preset, with the default filled in, or custom. */
    readonly difficulty: AIDifficulty | "custom";
    /** Parameters of the custom difficulty, defaults filled in; null for presets. */
    readonly custom: { readonly iterations: number; readonly exploration: number } | null;
    /** Seed from the configuration; null when omitted (Math.random). */
    readonly seed: number | null;
  }
  | {
    /** Built-in uniform random selection, which has no difficulty. */
    readonly engine: "random";
    readonly difficulty: null;
    readonly custom: null;
    /** Seed from the configuration; null when omitted (Math.random). */
    readonly seed: number | null;
  }
  | {
    /** An engine from aiProviders; its ID and options are not exposed. */
    readonly engine: "external";
    readonly difficulty: null;
    readonly custom: null;
    readonly seed: null;
  };

/** The AI configuration of each symbol; null for a human player. */
export type GamePlayers = {
  readonly O: AIPlayerSummary | null;
  readonly X: AIPlayerSummary | null;
};

/**
 * Time measured with the timing option, in milliseconds, up to the latest move.
 * After a win or draw it covers the whole game.
 */
export type GameTiming = {
  /**
   * Wall-clock time from the first start(), or step()/run() in AI-vs-AI, to the
   * latest move. It includes AI calculations, moveDelayMs pauses and waiting
   * for the next step(). 0 before the first move.
   */
  readonly gameTimeMs: number;
  /**
   * Time each player spent on its moves: a human from the start of its turn to
   * the accepted move, an AI from the request to the engine's answer, without
   * moveDelayMs pauses or waiting for step().
   */
  readonly playerTimeMs: { readonly O: number; readonly X: number };
};

type HumanIdentity = Exclude<SessionIdentity, { readonly mode: "aivsai" }>;
type AIIdentity = Exclude<SessionIdentity, { readonly mode: "pvp" }>;

type SnapshotBase = {
  /** Frozen row-major position; numeric labels are empty and O/X are occupied. */
  readonly board: BoardSnapshot;
  /** Frozen dimensions and winning-line metadata for the selected variant. */
  readonly variant: VariantDescriptor;
  /** O/X symbol to move; O opens each new game. After a win or draw, the player who would move next. */
  readonly currentPlayer: PlayerSymbol;
  /** Occupied cell count in the current position, including after undo. */
  readonly movesCount: number;
  /**
   * Whether a prior decision can be restored; an AI opening alone is not
   * undoable. Always false when the undo option is false.
   */
  readonly canUndo: boolean;
  /**
   * Frozen moves that produced the current position, oldest first. Undone moves
   * are excluded. The latest move is `moves.at(-1)`; replaying `moves.slice(0, n)`
   * from an empty board gives the position after n moves.
   */
  readonly moves: readonly GameMove[];
  /**
   * Frozen `movesCount` values that undoTo() can restore, in ascending order.
   * The last entry is the target of undo(); empty exactly when canUndo is false,
   * and always empty when the undo option is false.
   */
  readonly undoTargets: readonly number[];
  /** The game options undo, pause and timing; the same frozen object for the whole game. */
  readonly settings: GameSettings;
  /** The AI configuration of each symbol, null for humans; the same frozen object for the whole game. */
  readonly players: GamePlayers;
  /**
   * Measured time with the timing option, otherwise null. A new object only
   * after a move or restart; phase changes keep the reference.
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
 * board and legalMoves arrays. Narrow phase to determine result/input types.
 * Use canPlay to enable human input, and ai-thinking for an AI progress indicator.
 * The union prevents contradictory phase/result/input states; board legality
 * and turn ownership are also validated at runtime.
 */
export type SessionSnapshot = SnapshotBase & (
  | (SessionIdentity & RunningState & {
    /** Constructed but not started; no opening move has been calculated. */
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
    /** A win or draw; restart for a new game or undo when available. */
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

import type { AIDifficulty } from "@/ai/difficulty";
import type { AlphaBetaCustomOptions } from "@/ai/engines/alphabeta/config";
import type { MCTSCustomOptions } from "@/ai/engines/mcts/config";
import type { AIEngineId } from "@/ai/providers/players";
import type { AIProvider, ProviderConfig } from "@/ai/providers/types";
import type { GameMove, PlayerSymbol, VariantId } from "@/game/contracts";

/**
 * Selects a built-in or registered AI engine and its engine-specific options.
 * Omitted engine selects alpha-beta at normal difficulty. Random has no difficulty.
 * Alpha-beta and MCTS also accept difficulty "custom" with their own parameters.
 * Finite seeds reproduce move sequences; restart does not rewind them.
 */
export type AIConfig<Providers extends readonly AIProvider[] = readonly []> =
  | {
    /** Built-in alpha-beta search; the default engine when omitted. */
    readonly engine?: "alphabeta";
    /**
     * Search preset, easiest to strongest: easy, normal (default), hard, expert.
     * Only expert is unbeatable on classic-3x3. On vanishing-3x3 it plays
     * perfectly, so only a player who opens can beat it. Validate untrusted
     * input with isAIDifficulty().
     */
    readonly difficulty?: AIDifficulty;
    /** Parameters are accepted only with difficulty: "custom". */
    readonly custom?: never;
    /** Finite numeric seed; omitted means Math.random. Restart keeps the sequence. */
    readonly seed?: number
  }
  | {
    /** Built-in alpha-beta search; the default engine when omitted. */
    readonly engine?: "alphabeta";
    /** Uses the parameters in custom instead of a preset. */
    readonly difficulty: "custom";
    /**
     * Search depth and random-move rate. Omitted values use the normal preset;
     * getCapabilities() lists the ranges as customParameters.
     * @example { maxDepth: 3, mistakeRate: 0.05 }
     */
    readonly custom: AlphaBetaCustomOptions;
    /** Finite numeric seed; omitted means Math.random. Restart keeps the sequence. */
    readonly seed?: number
  }
  | {
    /** Built-in Monte Carlo tree search: plain MCTS on easy and normal, hybrid MCTS on hard and expert. */
    readonly engine: "mcts";
    /** Simulation preset, easiest to strongest: easy, normal (default), hard, expert. */
    readonly difficulty?: AIDifficulty;
    /** Parameters are accepted only with difficulty: "custom". */
    readonly custom?: never;
    /** Finite numeric seed; omitted means Math.random. Restart keeps the sequence. */
    readonly seed?: number
  }
  | {
    /** Built-in Monte Carlo tree search with hybrid playouts and your simulation settings. */
    readonly engine: "mcts";
    /** Uses the parameters in custom instead of a preset. */
    readonly difficulty: "custom";
    /**
     * Simulations per move and the exploration constant. Omitted values use the
     * normal preset; getCapabilities() lists the ranges as customParameters.
     * @example { iterations: 3000, exploration: 1 }
     */
    readonly custom: MCTSCustomOptions;
    /** Finite numeric seed; omitted means Math.random. Restart keeps the sequence. */
    readonly seed?: number
  }
  | {
    /** Chooses uniformly among legal cells without search. */
    readonly engine: "random";
    /** Random selection does not accept a difficulty. */
    readonly difficulty?: never;
    /** Random selection has no custom difficulty. */
    readonly custom?: never;
    /** Finite numeric seed; omitted means Math.random. Restart keeps the sequence. */
    readonly seed?: number
  }
  | {
    /**
     * A built-in engine chosen at runtime, for example with isAIEngineId(). It
     * plays at its default difficulty, because random has none to choose.
     */
    readonly engine: AIEngineId;
    /** Narrow the engine to alphabeta or mcts to choose a difficulty. */
    readonly difficulty?: never;
    /** Narrow the engine to alphabeta or mcts to choose custom parameters. */
    readonly custom?: never;
    /** Finite numeric seed; omitted means Math.random. Restart keeps the sequence. */
    readonly seed?: number
  }
  | {
    /** A built-in engine with presets, chosen at runtime. */
    readonly engine: Exclude<AIEngineId, "random">;
    /** Preset, easiest to strongest: easy, normal (default), hard, expert. */
    readonly difficulty?: AIDifficulty;
    /** Parameters depend on the engine: narrow it to one ID to choose them. */
    readonly custom?: never;
    /** Finite numeric seed; omitted means Math.random. Restart keeps the sequence. */
    readonly seed?: number
  }
  | ProviderConfig<Providers[number]>;

/**
 * Undo, pause, timing and the initial moves, shared by every mode. Omitted options keep the 2.x
 * behavior. Timing needs a game that can be neither undone nor paused, so
 * `timing: true` requires `undo: false` and `pause: false`, and no `initialMoves`.
 * @example { undo: false, pause: false, timing: true } // a timed, ranked game
 */
export type GameSettingsOptions =
  | {
    /** Allow undo() and undoTo(); default true. False refuses them with disabled. */
    readonly undo?: boolean;
    /** Allow stop() to pause the game; default true. False refuses it with disabled. */
    readonly pause?: boolean;
    /** Measure the game and each player's move time; default false. */
    readonly timing?: false;
    /**
     * Starts from the position after these moves instead of an empty board, for
     * example to resume a saved game from `snapshot.moves`. The moves must form
     * a legal game of the variant, as for replayBoard(); an invalid list throws.
     * The game is idle until start(), or step()/run() in AI-vs-AI, unless the
     * moves already finish it. They emit no events and can be undone; restart()
     * begins with an empty board. A forfeit or agreed draw is not a move.
     * @example { mode: "pvp", variant: saved.variant, initialMoves: saved.moves }
     */
    readonly initialMoves?: readonly GameMove[];
  }
  | {
    /** Timing requires undo to be disabled. */
    readonly undo: false;
    /** Timing requires pause to be disabled. */
    readonly pause: false;
    /**
     * Measure the game and each player's move time in snapshot.timing and the
     * game summary: wall-clock time for the game, turn time for humans and the
     * time from request to answer for AI players.
     */
    readonly timing: true;
    /** Not available with timing: the time spent on these moves is unknown. */
    readonly initialMoves?: never;
  };

/** Undo and pause are off in a remote game: one side alone cannot take back moves or stop the clock. */
type RemoteSettingsOptions = Extract<GameSettingsOptions, { readonly timing: true }> | {
  /** Undo is not available in a remote game. */
  readonly undo?: false;
  /** Pause is not available in a remote game. */
  readonly pause?: false;
  /** Measure the game and each player's move time; default false. */
  readonly timing?: false;
  /** Continues from the position after these moves, for example after a lost connection. */
  readonly initialMoves?: readonly GameMove[];
};

type CommonOptions<Providers extends readonly AIProvider[]> = {
  /**
   * Board variant: classic-3x3 (default), four-in-row-5x5, five-in-row-7x7, gomoku-15x15,
   * ultimate-9x9, vanishing-3x3, vanishing-5x5 or vanishing-7x7. The larger boards end in
   * a draw as soon as nobody can win, the vanishing variants when a position occurs three times.
   */
  readonly variant?: VariantId;
  /** Additional providers local to this game; IDs must be unique, including built-ins. */
  readonly aiProviders?: Providers;
};

type BaseOptions<Providers extends readonly AIProvider[]> = GameSettingsOptions & CommonOptions<Providers>;

/** Configuration for local human-vs-human play. AI options are not accepted. */
export type PvpOptions<Providers extends readonly AIProvider[] = readonly []> = BaseOptions<Providers> & {
  /** Selects local human-vs-human play. */
  readonly mode: "pvp";
  readonly humanSymbol?: never;
  readonly localSymbol?: never;
  readonly ai?: never;
  readonly aiPlayers?: never;
};

/** Configuration for one human against one AI engine. */
export type SinglePlayerOptions<Providers extends readonly AIProvider[] = readonly []> = BaseOptions<Providers> & {
  /** Selects human-vs-AI play with automatic AI replies. */
  readonly mode: "singleplayer";
  /** Human symbol; defaults to O. With X, start() awaits the AI opening. */
  readonly humanSymbol?: PlayerSymbol;
  readonly localSymbol?: never;
  /** AI engine and options; defaults to alpha-beta at normal difficulty. */
  readonly ai?: AIConfig<NoInfer<Providers>>;
  readonly aiPlayers?: never;
};

/** Configuration for two independently selected AI players. */
export type AivsAiOptions<Providers extends readonly AIProvider[] = readonly []> = BaseOptions<Providers> & {
  /** Selects AI-vs-AI play controlled through step() and run(). */
  readonly mode: "aivsai";
  /**
   * Exactly two configurations: O first, X second. Each owns a private engine
   * instance. Omitted means two alpha-beta players at normal difficulty, as [{}, {}].
   */
  readonly aiPlayers?: readonly [AIConfig<NoInfer<Providers>>, AIConfig<NoInfer<Providers>>];
  readonly humanSymbol?: never;
  readonly localSymbol?: never;
  readonly ai?: never;
};

/** Configuration for one side of a game between two devices. AI options are not accepted. */
export type RemoteOptions<Providers extends readonly AIProvider[] = readonly []> =
  RemoteSettingsOptions & CommonOptions<Providers> & {
    /** Selects play against a person whose moves your application receives. */
    readonly mode: "remote";
    /** The symbol played on this device; the opponent's device uses the other one. */
    readonly localSymbol: PlayerSymbol;
    readonly humanSymbol?: never;
    readonly ai?: never;
    readonly aiPlayers?: never;
  };

/** Configuration for a human-driven mode: local PvP or human-vs-AI. */
export type HumanOptions<Providers extends readonly AIProvider[] = readonly []> =
  | PvpOptions<Providers> | SinglePlayerOptions<Providers>;

/** Mode-specific game configuration accepted by the TicTacToe constructor. */
export type TicTacToeOptions<Providers extends readonly AIProvider[] = readonly []> =
  | PvpOptions<Providers> | SinglePlayerOptions<Providers> | AivsAiOptions<Providers> | RemoteOptions<Providers>;

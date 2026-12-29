import type { GameMove, PlayerSymbol, VariantDescriptor } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { GameStatus } from "@/game/types/Game.types";
import type { GameRules } from "@/strategies/strategies.types";

/** Frozen position and simulation rules supplied to one AI calculation. */
export type AIInput = {
  /** Frozen row-major board. Make a private copy before simulating moves. */
  readonly board: BoardSnapshot;
  /** O/X symbol whose legal move must be selected. */
  readonly aiSymbol: PlayerSymbol;
  /** The other fixed O/X symbol. */
  readonly opponentSymbol: PlayerSymbol;
  /** Result of the supplied position. */
  readonly gameStatus: Readonly<GameStatus>;
  /**
   * The move that produced the position, or null on an empty board. Pass it to
   * the rules, which need it on ultimate-9x9: it decides where the next move goes.
   */
  readonly lastMove: GameMove | null;
  /**
   * Every move that produced the position, oldest first; empty on an empty
   * board. Frozen and shared with the session snapshot, so copy it before
   * adding simulated moves.
   */
  readonly moves: readonly GameMove[];
  /** Resolved board dimensions and winning-line rules. */
  readonly variant: VariantDescriptor;
  /** Stateless simulation functions; these cannot be structured-cloned into a Worker. */
  readonly rules: GameRules;
};

/** Per-calculation cancellation context; completed requests are detached before later actions. */
export type AIRequest = {
  /** Aborted by stop, restart, valid undo or disposal. Remove listeners on completion. */
  readonly signal: AbortSignal
};

/** One privately owned, lazily initialized engine per AI player. */
export interface AIStrategy {
  /**
   * Selects a move without mutating the input. Initialize expensive resources
   * lazily here, and stop or discard this request's work when its signal aborts.
   * A newer request may begin immediately after cancellation; isolate its results.
   * @param input - Frozen position, symbols, variant and stateless simulation rules.
   * @param request - Distinct AbortSignal for this calculation.
   * @returns A promise for a legal zero-based cell index, validated again by the session.
   * @throws Reject with AIProviderError for initialization/timeout failures, or
   * another error for ai_failed; its message becomes the error message. A
   * synchronous throw is handled like a rejection. Invalid returned indices
   * produce illegal_ai_move.
   */
  calculateMove(input: AIInput, request: AIRequest): Promise<number>;
  /**
   * Synchronously releases all owned resources, including Workers and listeners.
   * The session calls this once on permanent disposal, including rollback after
   * another player's construction fails. Stop/restart/undo retain this strategy.
   * An exception is reported as uncaught and does not stop other cleanup.
   */
  dispose(): void;
}

/**
 * One numeric engine option that a setup screen can render as a field or slider.
 * Metadata only: describes the accepted range and the value used when omitted.
 */
export type AIParameterSpec = {
  /** integer accepts whole numbers only; number accepts any finite value. */
  readonly type: "integer" | "number";
  /** Smallest accepted value, inclusive. */
  readonly min: number;
  /** Largest accepted value, inclusive. */
  readonly max: number;
  /** Value used when the option is omitted; within min and max. */
  readonly default: number;
};

/** Parameters of an engine's custom difficulty on one variant, keyed by option name. */
export type AICustomParameters = Readonly<Record<string, AIParameterSpec>>;

/** Engine identity, compatibility and difficulty profiles for capability discovery. */
export type AIEngineMetadata = {
  /** Nonempty engine ID, unique within the game, including built-in IDs. */
  readonly id: string;
  /** Nonempty engine behavior version, independent of the t3core package version. */
  readonly version: string;
  /** Complete variant IDs supported by this engine, including their winning rules. */
  readonly supportedVariants: readonly string[];
  /** Accepted difficulty names; use an empty array for engines without profiles. */
  readonly difficulties: readonly string[];
  /** Member of difficulties used when omitted, or null when difficulties is empty. */
  readonly defaultDifficulty: string | null;
  /**
   * Whether the options accept a finite numeric seed; omitted means false.
   * Metadata for setup screens only: validateOptions() still checks the seed.
   */
  readonly acceptsSeed?: boolean;
  /**
   * Name of the search algorithm, such as alphabeta, shared by engines that
   * implement the same one, so a setup screen can group them. Metadata only.
   */
  readonly algorithm?: string;
  /** Language the engine is written in, such as typescript or rust. Metadata only. */
  readonly implementation?: string;
  /**
   * Parameters of the custom difficulty, keyed by supported variant ID. A
   * variant without an entry has no custom difficulty. Omit for engines without one.
   * Each entry needs at least one parameter whose default lies within its range.
   */
  readonly customParameters?: Readonly<Record<string, AICustomParameters>>;
};

/**
 * Registers a custom engine through aiProviders. Keep Id a string literal so
 * configuration types associate engine IDs with the correct options.
 * Metadata discovery never calls validateOptions() or create().
 *
 * Options is the normalized type passed to create(). Input is the type callers
 * write in configuration; supply it when validateOptions() fills defaults, for
 * example `AIProvider<"deep", { depth: number }, { depth?: number }>`.
 */
export interface AIProvider<
  Id extends string = string,
  Options extends object = object,
  Input extends object = Options,
> {
  /** Nonempty engine ID, unique within the game, including built-in IDs. */
  readonly id: Id;
  /** Nonempty engine behavior version, independent of the t3core package version. */
  readonly version: string;
  /** Complete variant IDs supported by this engine, including their winning rules. */
  readonly supportedVariants: readonly string[];
  /** Accepted difficulty names; use an empty array for engines without profiles. */
  readonly difficulties: readonly string[];
  /** Member of difficulties used when omitted, or null when difficulties is empty. */
  readonly defaultDifficulty: string | null;
  /**
   * Whether the options accept a finite numeric seed; omitted means false.
   * Metadata for setup screens only: validateOptions() still checks the seed.
   */
  readonly acceptsSeed?: boolean;
  /**
   * Name of the search algorithm, such as alphabeta, shared by engines that
   * implement the same one, so a setup screen can group them. Metadata only.
   */
  readonly algorithm?: string;
  /** Language the engine is written in, such as typescript or rust. Metadata only. */
  readonly implementation?: string;
  /**
   * Parameters of the custom difficulty, keyed by supported variant ID. A
   * variant without an entry has no custom difficulty. Omit for engines without one.
   * Each entry needs at least one parameter whose default lies within its range.
   */
  readonly customParameters?: Readonly<Record<string, AICustomParameters>>;
  /**
   * Validates and normalizes options without allocating engine resources.
   * The catalog checks compatibility and difficulty first and supplies the default
   * difficulty. Both AI-vs-AI players are validated before either factory runs.
   * @param options - Engine options with engine removed and default difficulty supplied.
   * @returns Typed normalized options; copy mutable data that the engine retains.
   * @throws Throw synchronously for invalid engine-specific options.
   */
  validateOptions(options: unknown): Options;
  /**
   * Creates a fresh, privately owned strategy for one player in one session.
   * This factory is synchronous; defer expensive initialization to calculateMove().
   * @param options - The normalized result of validateOptions().
   * @returns A new strategy whose resources are owned and disposed by the session.
   * @throws Clean up partially allocated resources before throwing; construction errors propagate.
   */
  create(options: Options): AIStrategy;
  /**
   * Type-only marker that keeps Input inferable when a provider object is
   * spread or not annotated. Leave it unset; the catalog never reads it.
   */
  readonly "~types"?: { readonly input: Input };
}

/** Caller-facing options: Input when the provider declares it, otherwise Options. */
type ProviderInput<Provider, Options> =
  Provider extends { readonly "~types"?: { readonly input: infer Input } }
    ? unknown extends Input ? Options : Input
    : Options;

export type ProviderConfig<Provider> =
  Provider extends AIProvider<infer Id, infer Options, object>
    ? Readonly<ProviderInput<Provider, Options>> & { readonly engine: Id }
    : never;

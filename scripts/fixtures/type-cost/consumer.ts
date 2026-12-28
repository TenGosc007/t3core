// A typical application's use of t3core, for measuring the type-checking cost
// that the package adds to a consumer project (`yarn size:check`). It uses
// only API shared by 2.x and 3.x, so benchmark reports can compare versions.
// Keep it stable: changing it changes the measured counts.
import type {
  AIConfig,
  AIProvider,
  GameSessionEventPayload,
  HumanInstance,
  PlayMoveResult,
  SessionSnapshot,
  TicTacToeOptions,
  VariantId,
} from "t3core";

import {
  AI_DIFFICULTIES,
  isAIDifficulty,
  isVariantId,
  TicTacToe,
  VARIANT_IDS,
} from "t3core";

// Setup screen: modes, variants, engines and difficulties.
const variants = TicTacToe.getVariants({ mode: "singleplayer" });
const capabilities = TicTacToe.getCapabilities({ variant: variants[0]?.id ?? "classic-3x3" });
const engineNames = capabilities.aiEngines.map((engine) => `${engine.id} (${engine.difficulties.join(", ")})`);
const savedVariant: unknown = "classic-3x3";
const variant: VariantId = isVariantId(savedVariant) ? savedVariant : VARIANT_IDS[0];
const savedDifficulty: unknown = "hard";
const difficulty = isAIDifficulty(savedDifficulty) ? savedDifficulty : AI_DIFFICULTIES[1];

// A custom engine registered for one game.
const firstMove: AIProvider<"first-move", { reverse: boolean }> = {
  id: "first-move",
  version: "1.0.0",
  supportedVariants: ["classic-3x3"],
  difficulties: [],
  defaultDifficulty: null,
  validateOptions(options) {
    if (typeof options !== "object" || options === null || !("reverse" in options) ||
        typeof options.reverse !== "boolean") {
      throw new TypeError("Expected reverse: boolean");
    }
    return { reverse: options.reverse };
  },
  create({ reverse }) {
    return {
      async calculateMove(input, { signal }) {
        if (signal.aborted) throw new Error("Request cancelled");
        const moves = input.rules.getLegalMoves(input.board, input.aiSymbol, input.lastMove);
        const index = reverse ? moves[moves.length - 1] : moves[0];
        if (index === undefined) throw new Error("No legal moves");
        return index;
      },
      dispose() {},
    };
  },
};

// Each mode, built from typed options.
const aiConfig: AIConfig = { engine: "alphabeta", difficulty, seed: 7 };
const options: TicTacToeOptions = { mode: "singleplayer", variant, humanSymbol: "X", ai: aiConfig };
const single = new TicTacToe(options);
const pvp = new TicTacToe({ mode: "pvp", variant });
const custom = new TicTacToe({
  mode: "singleplayer",
  aiProviders: [firstMove],
  ai: { engine: "first-move", reverse: true },
});
const autoplay = new TicTacToe({
  mode: "aivsai",
  aiProviders: [firstMove],
  aiPlayers: [{ engine: "first-move", reverse: false }, { engine: "random", seed: 3 }],
});

// Rendering: narrow the snapshot on phase and result.
function describe(snapshot: SessionSnapshot): string {
  const cells = snapshot.board.map((field) => (typeof field === "number" ? "." : field)).join("");
  switch (snapshot.phase) {
    case "finished":
      return snapshot.gameStatus.status === "win"
        ? `${cells}: ${snapshot.gameStatus.winner} wins on ${snapshot.gameStatus.lines.flat().join(",")}`
        : `${cells}: draw`;
    case "error":
      return `${cells}: ${snapshot.error.code} ${snapshot.error.message}`;
    case "human-turn":
      return `${cells}: ${snapshot.currentPlayer} to move, ${snapshot.legalMoves.length} legal moves`;
    default:
      return `${cells}: ${snapshot.phase}, undo ${snapshot.canUndo ? snapshot.undoTargets.join(",") : "none"}`;
  }
}

function explain(result: PlayMoveResult): string {
  switch (result.status) {
    case "success":
      return "played";
    case "rejected":
      return `refused: ${result.reason}`;
    case "aborted":
      return "aborted";
    case "error":
      return `engine failed: ${result.error.code}`;
  }
}

// Human-driven play with subscriptions and typed gameplay events.
async function play(game: HumanInstance, moves: readonly number[]): Promise<string[]> {
  const log: string[] = [];
  const unsubscribe = game.subscribe(() => log.push(describe(game.getSnapshot())));
  const onMove = ({ player, position }: GameSessionEventPayload<"move">) => log.push(`${player}@${position}`);
  game.on("move", onMove);
  game.on("finished", ({ result }) => log.push(result.status));
  await game.start();
  for (const move of moves) log.push(explain(await game.playMove(move)));
  const undo = game.undo();
  if (undo.status === "rejected") log.push(undo.reason);
  game.off("move", onMove);
  unsubscribe();
  return log;
}

export async function main(): Promise<void> {
  console.log(engineNames, await play(pvp, [4, 0, 8]), await play(single, [0]), await play(custom, [4]));
  const result = await autoplay.run({ moveDelayMs: 0 });
  if (result.status === "success") console.log(result.value.status);
  for (const game of [single, pvp, custom, autoplay]) game.dispose();
}

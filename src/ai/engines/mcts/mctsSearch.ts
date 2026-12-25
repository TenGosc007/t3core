import type { VariantDescriptor } from "@/game/contracts";
import type { BoardSnapshot } from "@/game/types/Board.types";
import type { PlayerSymbol } from "@/game/types/Symbol.types";

import { AI, EMPTY, getLineGeometry, LinePosition, OPPONENT, type Side } from "@/ai/engines/linePosition";

/** Search settings of one MCTS level on one board. */
export type MCTSSettings = {
  /** Simulations per move; the only budget, so a seed reproduces the moves. */
  readonly iterations: number;
  /** UCT exploration constant: higher values try less visited moves more often. */
  readonly exploration: number;
  /**
   * Hybrid MCTS: the tree plays a winning move or a forced block when one
   * exists, and playouts take a win, block a loss and otherwise prefer the
   * most promising of a few cells near the symbols. Without it, the tree
   * considers every nearby cell and playouts pick random empty cells, as in plain MCTS.
   */
  readonly smartPlayouts: boolean;
  /** Field of view of the tree: moves are empty cells within this many cells of an occupied one. */
  readonly radius: number;
  /** Playout length cap in plies; a capped playout is scored by the line heuristic. */
  readonly playoutLimit: number;
};

/** Work between two yields to the event loop, in milliseconds. */
const SLICE_MS = 12;
/** Random cells tried before a playout falls back to a scan. */
const SAMPLE_TRIES = 48;
/** Nearby cells compared by a smart playout move. */
const SMART_SAMPLES = 3;

const other = (side: Side): Side => (side === AI ? OPPONENT : AI);

/** A tree node: the position after `player` played `move`. */
class Node {
  readonly children: Node[] = [];
  /** Moves not yet expanded, most promising first; computed on the first visit. */
  untried: number[] | null = null;
  visits = 0;
  /** Sum of playout results for `player`: 1 for a win, 0.5 for a draw. */
  wins = 0;

  constructor(
    readonly move: number,
    readonly player: Side,
    readonly parent: Node | null,
    /** Result for the AI when the move ended the game, otherwise null. */
    readonly terminal: number | null,
  ) {}
}

/** Shared state of one calculation. */
type Search = {
  readonly position: LinePosition;
  readonly settings: MCTSSettings;
  readonly rng: () => number;
  /** Heuristic total that maps to a result of about 0.88 for a capped playout. */
  readonly scale: number;
};

/** The child with the best upper confidence bound (UCT). */
function select(node: Node, exploration: number): Node {
  const logVisits = Math.log(node.visits);
  let best: Node | undefined;
  let bestValue = -Infinity;
  for (const child of node.children) {
    const value = child.wins / child.visits + exploration * Math.sqrt(logVisits / child.visits);
    if (value > bestValue) {
      bestValue = value;
      best = child;
    }
  }
  if (best === undefined) throw new Error("MCTS selected a node without children.");
  return best;
}

/** A random empty cell; with `near`, only cells next to a symbol qualify when one is found. */
function sampleCell(position: LinePosition, rng: () => number, near: boolean): number {
  const size = position.cells.length;
  for (let attempt = 0; attempt < SAMPLE_TRIES; attempt++) {
    const cell = Math.floor(rng() * size);
    if (position.cells[cell] === EMPTY && (!near || position.hasNeighbor(cell, 1))) return cell;
  }
  const start = Math.floor(rng() * size);
  for (let offset = 0; offset < size; offset++) {
    const cell = (start + offset) % size;
    if (position.cells[cell] === EMPTY) return cell;
  }
  return -1;
}

/** Hybrid playout move: win, block, or the most promising of a few nearby cells. */
function smartMove(position: LinePosition, toMove: Side, rng: () => number): number {
  const win = position.threatCell(toMove);
  if (win !== -1) return win;
  const block = position.threatCell(other(toMove));
  if (block !== -1) return block;
  let best = sampleCell(position, rng, true);
  let bestPriority = position.priority(best);
  for (let sample = 1; sample < SMART_SAMPLES; sample++) {
    const cell = sampleCell(position, rng, true);
    if (cell === best) continue;
    const priority = position.priority(cell);
    if (priority > bestPriority) {
      best = cell;
      bestPriority = priority;
    }
  }
  return best;
}

/**
 * Moves the tree considers for `toMove`. Hybrid MCTS keeps only a win, or else
 * the block of the opponent's win, when one exists; plain MCTS keeps every nearby cell.
 */
function treeMoves(search: Search, toMove: Side): number[] {
  const { position, settings } = search;
  if (settings.smartPlayouts) {
    const win = position.threatCell(toMove);
    if (win !== -1) return [win];
    const block = position.threatCell(other(toMove));
    if (block !== -1) return [block];
  }
  return position.candidates(settings.radius);
}

/** Plays to the end or the ply cap; returns the result for the AI. */
function playout(search: Search, toMove: Side, placed: [number, Side][]): number {
  const { position, settings, rng } = search;
  let side = toMove;
  for (let ply = 0; ply < settings.playoutLimit; ply++) {
    if (position.isDrawn(side)) return 0.5;
    const move = settings.smartPlayouts ? smartMove(position, side, rng) : sampleCell(position, rng, false);
    placed.push([move, side]);
    if (position.place(move, side)) return side === AI ? 1 : 0;
    side = other(side);
  }
  return 0.5 + 0.5 * Math.tanh(position.score / search.scale);
}

/** Expands one unexplored move of `node`; `toMove` plays it. */
function expand(search: Search, node: Node, move: number, toMove: Side, placed: [number, Side][]): Node {
  const { position } = search;
  placed.push([move, toMove]);
  const won = position.place(move, toMove);
  const terminal = won ? (toMove === AI ? 1 : 0) : position.isDrawn(other(toMove)) ? 0.5 : null;
  const child = new Node(move, toMove, node, terminal);
  node.children.push(child);
  return child;
}

/** One selection, expansion, playout and backpropagation; the position is restored afterwards. */
function iterate(search: Search, root: Node): void {
  const { position, settings } = search;
  const placed: [number, Side][] = [];
  let node = root;
  let toMove: Side = AI;
  while (node.terminal === null) {
    node.untried ??= treeMoves(search, toMove);
    const move = node.untried.shift();
    if (move !== undefined) {
      node = expand(search, node, move, toMove, placed);
      toMove = other(toMove);
      break;
    }
    node = select(node, settings.exploration);
    placed.push([node.move, node.player]);
    position.place(node.move, node.player);
    toMove = other(node.player);
  }
  const result = node.terminal ?? playout(search, toMove, placed);
  for (let current: Node | null = node; current !== null; current = current.parent) {
    current.visits++;
    current.wins += current.player === AI ? result : 1 - result;
  }
  for (let index = placed.length - 1; index >= 0; index--) {
    const entry = placed[index];
    if (entry !== undefined) position.remove(entry[0], entry[1]);
  }
}

/**
 * Runs `callback` in a later macrotask, so timers, rendering and abort
 * listeners run first. Node.js has setImmediate, which costs nothing and
 * lets every loop phase run between slices. Browsers use a message port: a
 * chain of nested `setTimeout(0)` calls is clamped to 4 ms, and background
 * tabs throttle timers to once a second, which would slow a calculation of
 * many slices far more than its own work. A timer remains the fallback.
 */
const scheduleMacrotask: (callback: () => void) => void =
  typeof setImmediate === "function"
    ? (callback) => { setImmediate(callback); }
    : typeof MessageChannel === "function"
      ? (callback) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => {
          port1.close();
          callback();
        };
        port2.postMessage(null);
      }
      : (callback) => { setTimeout(callback, 0); };

function yieldToEventLoop(): Promise<void> {
  return new Promise(scheduleMacrotask);
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) throw new Error("AI request aborted.");
}

/**
 * Chooses a move with Monte Carlo tree search: UCT selection over the moves
 * near the symbols, playouts, and the most visited move at the root. Work is
 * split into slices with a yield to the event loop between them, so timers,
 * rendering and an abort can run during a long calculation. The slices never
 * change the random sequence, so a seeded generator reproduces the moves.
 * @param board - Frozen position with at least one empty cell; it is copied, never mutated.
 * @param rng - Random source for playouts.
 * @param signal - Rejects the calculation at the next slice once aborted.
 * @returns A legal zero-based cell index.
 */
export async function chooseMCTSMove(
  board: BoardSnapshot,
  variant: VariantDescriptor,
  aiSymbol: PlayerSymbol,
  settings: MCTSSettings,
  rng: () => number,
  signal?: AbortSignal,
): Promise<number> {
  throwIfAborted(signal);
  const geometry = getLineGeometry(variant);
  const position = new LinePosition(geometry, board, aiSymbol);
  const search: Search = { position, settings, rng, scale: geometry.weights[variant.winLength - 1] ?? 1 };
  const root = new Node(-1, OPPONENT, null, null);
  root.untried = treeMoves(search, AI);
  const [only] = root.untried;
  if (root.untried.length === 1 && only !== undefined) return only;

  let deadline = performance.now() + SLICE_MS;
  for (let iteration = 0; iteration < settings.iterations; iteration++) {
    iterate(search, root);
    if (performance.now() >= deadline) {
      await yieldToEventLoop();
      throwIfAborted(signal);
      deadline = performance.now() + SLICE_MS;
    }
  }
  let best: Node | undefined;
  for (const child of root.children) if (best === undefined || child.visits > best.visits) best = child;
  return best?.move ?? -1;
}

import type { MCTSSettings } from "./config";
import type { SearchGame } from "./searchGame";

import { AI, OPPONENT, type Side } from "@/ai/engines/linePosition";

/** Work between two yields to the event loop, in milliseconds. */
const SLICE_MS = 12;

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

/** Plays to the end or the ply cap; returns the result for the AI. */
function playout(game: SearchGame, limit: number, toMove: Side, placed: [number, Side][]): number {
  let side = toMove;
  for (let ply = 0; ply < limit; ply++) {
    if (game.isDrawn(side)) return 0.5;
    const move = game.playoutMove(side);
    placed.push([move, side]);
    if (game.place(move, side)) return side === AI ? 1 : 0;
    side = other(side);
  }
  return game.estimate();
}

/** Expands one unexplored move of `node`; `toMove` plays it. */
function expand(game: SearchGame, node: Node, move: number, toMove: Side, placed: [number, Side][]): Node {
  placed.push([move, toMove]);
  const won = game.place(move, toMove);
  const terminal = won ? (toMove === AI ? 1 : 0) : game.isDrawn(other(toMove)) ? 0.5 : null;
  const child = new Node(move, toMove, node, terminal);
  node.children.push(child);
  return child;
}

/** One selection, expansion, playout and backpropagation; the position is restored afterwards. */
function iterate(game: SearchGame, settings: MCTSSettings, root: Node): void {
  const placed: [number, Side][] = [];
  let node = root;
  let toMove: Side = AI;
  while (node.terminal === null) {
    node.untried ??= game.treeMoves(toMove);
    const move = node.untried.shift();
    if (move !== undefined) {
      node = expand(game, node, move, toMove, placed);
      toMove = other(toMove);
      break;
    }
    node = select(node, settings.exploration);
    placed.push([node.move, node.player]);
    game.place(node.move, node.player);
    toMove = other(node.player);
  }
  const result = node.terminal ?? playout(game, settings.playoutLimit, toMove, placed);
  for (let current: Node | null = node; current !== null; current = current.parent) {
    current.visits++;
    current.wins += current.player === AI ? result : 1 - result;
  }
  for (let index = placed.length - 1; index >= 0; index--) {
    const entry = placed[index];
    if (entry !== undefined) game.remove(entry[0], entry[1]);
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
 * the game considers, playouts, and the most visited move at the root. Work is
 * split into slices with a yield to the event loop between them, so timers,
 * rendering and an abort can run during a long calculation. The slices never
 * change the random sequence, so a seeded generator reproduces the moves.
 * @param game - A running position with the AI to move and its random source.
 * @param signal - Rejects the calculation at the next slice once aborted.
 * @returns A legal zero-based cell index.
 */
export async function chooseMCTSMove(
  game: SearchGame,
  settings: MCTSSettings,
  signal?: AbortSignal,
): Promise<number> {
  throwIfAborted(signal);
  const root = new Node(-1, OPPONENT, null, null);
  root.untried = game.treeMoves(AI);
  const [only] = root.untried;
  if (root.untried.length === 1 && only !== undefined) return only;

  let deadline = performance.now() + SLICE_MS;
  for (let iteration = 0; iteration < settings.iterations; iteration++) {
    iterate(game, settings, root);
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

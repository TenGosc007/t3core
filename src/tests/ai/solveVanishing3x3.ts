import type { GameMove, PlayerSymbol } from "@/game/contracts";

import { createLineWindows } from "@/utils/lineWindows";

/** Cells of the player to move and of the opponent, each oldest first. */
type State = { readonly own: readonly number[]; readonly other: readonly number[] };

const LIMIT = 3;
const LINES = createLineWindows(3, 3, 3);

const wins = (cells: readonly number[]) => LINES.some((line) => line.every((cell) => cells.includes(cell)));
const keyOf = ({ own, other }: State) => own.join("") + "/" + other.join("");

/** Plays `cell` in an independent implementation of the rules; null when it wins. */
function play({ own, other }: State, cell: number): State | null {
  const next = [...own.slice(own.length === LIMIT ? 1 : 0), cell];
  return wins(next) ? null : { own: other, other: next };
}

const legalCells = ({ own, other }: State) =>
  Array.from({ length: 9 }, (_, cell) => cell).filter((cell) => !own.includes(cell) && !other.includes(cell));

/**
 * Solves vanishing-3x3 exactly by retrograde analysis, sharing no code with
 * the engines. The value of a position is the number of plies to a forced win
 * of the player to move, negative for a forced loss and 0 when neither side can force one.
 */
export function solveVanishing3x3() {
  const start: State = { own: [], other: [] };
  const states: State[] = [start];
  const ids = new Map([[keyOf(start), 0]]);
  const children: number[][] = [];
  const values: number[] = [];
  for (const state of states) {
    const next: number[] = [];
    let winning = false;
    for (const cell of legalCells(state)) {
      const child = play(state, cell);
      if (child === null) { winning = true; continue; }
      const key = keyOf(child);
      let id = ids.get(key);
      if (id === undefined) {
        id = states.push(child) - 1;
        ids.set(key, id);
      }
      next.push(id);
    }
    children.push(next);
    values.push(winning ? 1 : 0);
  }
  const valueAt = (id: number) => values[id] ?? 0;
  for (let plies = 2, changed = true; changed; plies++) {
    const updates: [number, number][] = [];
    values.forEach((value, id) => {
      const next = children[id] ?? [];
      if (value !== 0) return;
      if (next.some((child) => valueAt(child) < 0)) updates.push([id, plies]);
      else if (next.every((child) => valueAt(child) > 0)) updates.push([id, -plies]);
    });
    for (const [id, value] of updates) values[id] = value;
    changed = updates.length > 0;
  }
  const valueOf = (state: State) => valueAt(ids.get(keyOf(state)) ?? -1);
  return {
    states,
    valueOf,
    /** Value of playing `cell`, for the player who plays it. */
    valueAfter: (state: State, cell: number) => {
      const child = play(state, cell);
      if (child === null) return 1;
      const value = valueOf(child);
      return value === 0 ? 0 : value > 0 ? -value - 1 : -value + 1;
    },
  };
}

/** A list of moves that leads to the state; O opened the game. */
export function movesOf({ own, other }: State): { moves: readonly GameMove[]; toMove: PlayerSymbol } {
  const toMove = other.length > own.length ? "X" : "O";
  const [first, second] = toMove === "O" ? [own, other] : [other, own];
  const moves = first.flatMap((position, turn): GameMove[] => {
    const reply = second[turn];
    return reply === undefined ? [{ player: "O", position }] : [{ player: "O", position }, { player: "X", position: reply }];
  });
  return { moves, toMove };
}

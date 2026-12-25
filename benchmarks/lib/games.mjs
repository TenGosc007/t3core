// Scripted games shared by the benchmark suites. Moves come from a seeded PRNG
// over the legal moves or from a fixed rule, so every version plays the same games.

/** The legal move closest to the board center; ties go to the lowest index. */
export function centralMove(snapshot) {
  const { rows, columns } = snapshot.variant;
  const distance = (index) =>
    Math.abs(Math.floor(index / columns) - (rows - 1) / 2) + Math.abs((index % columns) - (columns - 1) / 2);
  return snapshot.legalMoves.reduce((best, move) => (distance(move) < distance(best) ? move : best));
}

/**
 * Plays a started PvP game to its end with random legal moves. `playMove`
 * plays one move and can be replaced to time it.
 */
export async function playRandomPvp(game, random, playMove = (move) => game.playMove(move)) {
  let snapshot = game.getSnapshot();
  while (snapshot.phase === "human-turn") {
    const moves = snapshot.legalMoves;
    await playMove(moves[Math.floor(random() * moves.length)]);
    snapshot = game.getSnapshot();
  }
}

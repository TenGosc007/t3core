// Scripted games shared by the benchmark suites. Moves come from a seeded PRNG
// over the legal moves, so every version plays the same games.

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

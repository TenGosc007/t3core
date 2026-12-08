/**
 * Detects the winner from a row-major board slice.
 *
 * Empty slots are expected to be numeric labels (`number`), and occupied slots
 * are string symbols (`TSymbol`). A combination wins only when all its fields
 * contain the same non-empty symbol.
 *
 * @param fields - Board slice matching {@link BoardSnapshot}.
 * @param winningCombinations - List of index combinations that define a win.
 *   Invariant: every index MUST be in `[0, fields.length)`. Out-of-range
 *   indices yield no winner instead of throwing.
 * @returns The winning symbol, or `null` if there is no winner.
 */
export function getWinnerFromFields<TSymbol extends string>(
  fields: readonly (number | TSymbol)[],
  winningCombinations: readonly (readonly number[])[],
): TSymbol | null {
  for (const combination of winningCombinations) {
    const firstIdx = combination[0];
    if (firstIdx === undefined) continue;

    const field = fields[firstIdx];
    const isWinningCombination = combination.every((i) => fields[i] === field);

    if (typeof field === "string" && isWinningCombination) {
      return field;
    }
  }

  return null;
}

/**
 * Finds the winner and every line it completed, for result reporting.
 * Use {@link getWinnerFromFields} in search loops, where only the symbol matters.
 *
 * @param fields - Board slice matching {@link BoardSnapshot}.
 * @param winningCombinations - List of index combinations that define a win.
 * @returns The winning symbol with its completed combinations (the same
 *   references as in `winningCombinations`), or `null` if there is no winner.
 */
export function getWinningLines<TSymbol extends string>(
  fields: readonly (number | TSymbol)[],
  winningCombinations: readonly (readonly number[])[],
): { winner: TSymbol; lines: readonly (readonly number[])[] } | null {
  const winner = getWinnerFromFields(fields, winningCombinations);
  if (winner === null) return null;
  const lines = winningCombinations.filter(
    (combination) => combination.length > 0 && combination.every((i) => fields[i] === winner),
  );
  return { winner, lines };
}

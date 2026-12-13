/**
 * Detects the winner from a row-major board slice.
 *
 * Empty slots are expected to be numeric labels (`number`), and occupied slots
 * are string symbols (`TSymbol`). A combination wins only when all its fields
 * contain the same non-empty symbol. Plain loops keep this allocation-free:
 * the larger boards check hundreds of windows several times per move.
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
    const symbol = completedBy(fields, combination);
    if (symbol !== null) return symbol;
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
  const lines = winningCombinations.filter((combination) => completedBy(fields, combination) === winner);
  return { winner, lines };
}

/** The symbol that fills every cell of `combination`, or null for an empty or mixed combination. */
function completedBy<TSymbol extends string>(
  fields: readonly (number | TSymbol)[],
  combination: readonly number[],
): TSymbol | null {
  const first = combination[0];
  if (first === undefined) return null;
  const symbol = fields[first];
  if (typeof symbol !== "string") return null;
  for (let step = 1; step < combination.length; step++) {
    const index = combination[step];
    if (index === undefined || fields[index] !== symbol) return null;
  }
  return symbol;
}

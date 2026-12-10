/**
 * Releases every owned strategy even if another strategy's cleanup throws.
 * @returns The cleanup exceptions, in disposal order; empty when all succeeded.
 */
export function disposeStrategies(strategies: readonly { dispose?(): void }[]): unknown[] {
  const failures: unknown[] = [];
  for (const strategy of new Set(strategies)) {
    try { strategy.dispose?.(); } catch (error) { failures.push(error); }
  }
  return failures;
}

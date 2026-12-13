// Summary statistics of benchmark samples, computed by the runner.

/** Value at a percentile (0–100) by the nearest-rank method. */
function percentile(sorted, p) {
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1];
}

/**
 * Median, p75, p99, maximum, mean and the relative margin of error of the
 * mean at 95% confidence, in percent. A large margin means the samples
 * disagree and the comparison is less reliable.
 */
export function summarize(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const count = sorted.length;
  const mean = sorted.reduce((sum, value) => sum + value, 0) / count;
  const variance = count > 1
    ? sorted.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (count - 1)
    : 0;
  const marginOfError = mean > 0 ? (1.96 * Math.sqrt(variance / count) / mean) * 100 : 0;
  return {
    samples: count,
    median: percentile(sorted, 50),
    p75: percentile(sorted, 75),
    p99: percentile(sorted, 99),
    max: sorted[count - 1],
    mean,
    marginOfError,
  };
}

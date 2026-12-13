// Measurement helpers used inside a benchmark worker process. Every helper
// returns raw samples in milliseconds; statistics are computed by the runner.
import { performance } from "node:perf_hooks";
import { setImmediate } from "node:timers";

/** Mulberry32: a small seeded PRNG, so scripted games repeat across versions. */
export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Samples a fast synchronous operation. Calls are batched so that each sample
 * lasts about `sampleMs`, then divided by the batch size: timer resolution and
 * call overhead do not dominate operations that take nanoseconds.
 */
export function sampleSync(fn, { samples = 30, sampleMs = 2, warmupMs = 50 } = {}) {
  const warmupEnd = performance.now() + warmupMs;
  while (performance.now() < warmupEnd) fn();

  let batch = 1;
  for (;;) {
    const started = performance.now();
    for (let i = 0; i < batch; i++) fn();
    if (performance.now() - started >= sampleMs || batch >= 1 << 24) break;
    batch *= 2;
  }

  const results = [];
  for (let sample = 0; sample < samples; sample++) {
    const started = performance.now();
    for (let i = 0; i < batch; i++) fn();
    results.push((performance.now() - started) / batch);
  }
  return results;
}

/** Measures one awaited call and returns its duration in milliseconds. */
export async function time(fn) {
  const started = performance.now();
  await fn();
  return performance.now() - started;
}

/**
 * Runs an asynchronous operation and returns its duration together with the
 * longest time the event loop could not run other work. A ticker reschedules
 * itself with setImmediate; the largest gap between two ticks is the longest
 * synchronous block, the time a UI would freeze.
 */
export async function measureBlocking(fn) {
  let running = true;
  let last = performance.now();
  let longest = 0;
  const tick = () => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
    if (running) setImmediate(tick);
  };
  setImmediate(tick);
  const started = performance.now();
  try {
    await fn();
  } finally {
    running = false;
  }
  const duration = performance.now() - started;
  // The work between the last tick and completion also blocked the loop.
  longest = Math.max(longest, performance.now() - last);
  return { duration, longest };
}

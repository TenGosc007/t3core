// Heap measurements and leak detection. Both need a garbage collector that
// the caller can trigger: run Node.js with --expose-gc and pass globalThis.gc.
import { setTimeout as delay } from "node:timers/promises";
import { getHeapStatistics } from "node:v8";

/**
 * Lets pending timers, immediates and promise jobs finish, then collects
 * garbage several times. WeakRef targets survive the job that created them,
 * so the waits also release those.
 */
async function settleAndCollect(gc) {
  for (let i = 0; i < 3; i++) {
    await delay(10);
    gc();
  }
}

/**
 * Creates `count` objects with `create`, keeps only weak references and
 * returns how many are still reachable after garbage collection. Zero means
 * nothing else holds them; anything more is a leak.
 *
 * Work that ends asynchronously, such as an AI calculation that notices its
 * cancellation at its next yield, can hold an object briefly. Collection is
 * repeated until every object is gone or `deadlineMs` passes, so a slow
 * machine does not report a leak, and a passing check still ends quickly.
 */
export async function countRetained(gc, create, { count = 20, deadlineMs = 2000 } = {}) {
  const references = [];
  for (let i = 0; i < count; i++) references.push(new WeakRef(await create(i)));
  const deadline = Date.now() + deadlineMs;
  let retained;
  do {
    await settleAndCollect(gc);
    retained = references.filter((reference) => reference.deref() !== undefined).length;
  } while (retained > 0 && Date.now() < deadline);
  return retained;
}

/**
 * Heap bytes retained per object while `count` objects from `create` are
 * alive, measured after garbage collection.
 */
export async function retainedBytes(gc, create, count) {
  await settleAndCollect(gc);
  const before = getHeapStatistics().used_heap_size;
  const kept = [];
  for (let i = 0; i < count; i++) kept.push(await create(i));
  await settleAndCollect(gc);
  const after = getHeapStatistics().used_heap_size;
  if (kept.length !== count) throw new Error("Objects were lost before measuring");
  return (after - before) / count;
}

import { afterEach, beforeEach, expect, test } from "vitest";
import { vi } from "vitest";

import { makeAI, success } from "./lifecycle.helpers";

const DELAY = 100;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Records the phase of every published snapshot. */
function recordPhases(session: ReturnType<typeof makeAI>): string[] {
  const phases: string[] = [];
  session.subscribe(() => phases.push(session.snapshot.phase));
  return phases;
}

test("a paced run waits before each move in ai-ready and calculates in ai-thinking", async () => {
  const session = makeAI();
  const phases = recordPhases(session);
  const pending = session.run({ moveDelayMs: DELAY });

  await vi.advanceTimersByTimeAsync(0);
  expect(session.snapshot).toMatchObject({ phase: "ai-ready", movesCount: 0 });
  await vi.advanceTimersByTimeAsync(DELAY - 1);
  expect(session.movesCount).toBe(0);
  await vi.advanceTimersByTimeAsync(1);
  expect(session.snapshot).toMatchObject({ phase: "ai-ready", movesCount: 1 });
  await vi.advanceTimersByTimeAsync(DELAY);
  expect(session.movesCount).toBe(2);

  await vi.runAllTimersAsync();
  const result = await pending;
  expect(result.status).toBe("success");
  expect(session.snapshot.phase).toBe("finished");
  // Each move: ai-thinking while calculating, then ai-ready for the next pause.
  expect(phases.slice(0, 5)).toEqual(["ai-ready", "ai-thinking", "ai-ready", "ai-thinking", "ai-ready"]);
  expect(vi.getTimerCount()).toBe(0);
});

test("other AI actions are busy during a pause, so steps never overlap", async () => {
  const session = makeAI();
  const pending = session.run({ moveDelayMs: DELAY });
  await vi.advanceTimersByTimeAsync(0);

  expect(await session.step()).toEqual({ status: "rejected", reason: "busy" });
  expect(await session.run()).toEqual({ status: "rejected", reason: "busy" });

  await vi.runAllTimersAsync();
  expect((await pending).status).toBe("success");
});

test("stop ends a pause at once, leaves no timer, and run resumes the game", async () => {
  const session = makeAI();
  const pending = session.run({ moveDelayMs: DELAY });
  await vi.advanceTimersByTimeAsync(DELAY);
  expect(session.movesCount).toBe(1);

  expect(session.stop()).toEqual(success);
  expect(await pending).toEqual({ status: "aborted" });
  expect(session.snapshot).toMatchObject({ phase: "paused", movesCount: 1 });
  expect(vi.getTimerCount()).toBe(0);

  const resumed = session.run({ moveDelayMs: DELAY });
  await vi.runAllTimersAsync();
  expect((await resumed).status).toBe("success");
  expect(session.snapshot.phase).toBe("finished");
});

test("restart, undo and dispose end a pause without a late move", async () => {
  for (const interrupt of ["restart", "undo", "dispose"] as const) {
    const session = makeAI();
    const pending = session.run({ moveDelayMs: DELAY });
    await vi.advanceTimersByTimeAsync(DELAY);
    expect(session.movesCount).toBe(1);

    if (interrupt === "restart") await session.restart();
    else if (interrupt === "undo") expect(session.undo()).toEqual(success);
    else session.dispose();

    expect(await pending).toEqual({ status: "aborted" });
    const state = session.snapshot;
    await vi.advanceTimersByTimeAsync(DELAY * 3);
    expect(session.snapshot).toBe(state);
    // Restart and undo return to the empty board; dispose keeps the final position.
    expect(session.movesCount).toBe(interrupt === "dispose" ? 1 : 0);
    expect(vi.getTimerCount()).toBe(0);
  }
});

test("a watcher keeps a game running: run() is accepted right after undoTo() and restart()", async () => {
  const session = makeAI();
  const first = session.run({ moveDelayMs: DELAY });
  await vi.advanceTimersByTimeAsync(DELAY * 3);
  expect(session.movesCount).toBe(3);

  // Both release the session synchronously, so a new run starts without busy.
  expect(session.undoTo(1)).toEqual(success);
  const resumed = session.run({ moveDelayMs: DELAY });
  expect(await first).toEqual({ status: "aborted" });
  await vi.advanceTimersByTimeAsync(DELAY);
  expect(session.movesCount).toBe(2);

  const restarting = session.restart();
  const again = session.run({ moveDelayMs: DELAY });
  expect(await restarting).toEqual(success);
  expect(await resumed).toEqual({ status: "aborted" });
  expect(session.movesCount).toBe(0);
  await vi.runAllTimersAsync();
  expect((await again).status).toBe("success");
  expect(session.snapshot.phase).toBe("finished");
});

test("a run without a delay keeps ai-thinking between moves", async () => {
  for (const options of [undefined, {}, { moveDelayMs: 0 }]) {
    const session = makeAI();
    const phases = recordPhases(session);
    expect((await session.run(options)).status).toBe("success");
    expect(phases).not.toContain("ai-ready");
    expect(vi.getTimerCount()).toBe(0);
  }
});

test("invalid run options reject with TypeError or RangeError before any move", async () => {
  const session = makeAI();
  const run = (options: unknown) => Reflect.apply(session.run, session, [options]);
  for (const options of [null, [], 5, { delay: 10 }, { moveDelayMs: "10" }, { moveDelayMs: Number.NaN }]) {
    await expect(run(options)).rejects.toThrow(TypeError);
  }
  for (const moveDelayMs of [-1, Infinity, 2_147_483_648]) {
    await expect(run({ moveDelayMs })).rejects.toThrow(RangeError);
  }
  expect(session.snapshot).toMatchObject({ phase: "idle", movesCount: 0 });
  expect((await run({ moveDelayMs: undefined })).status).toBe("success");
});

import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

import { countRetained } from "./memory.mjs";

// Exposes the garbage collector inside the test process, as --expose-gc would.
setFlagsFromString("--expose-gc");
const gc = runInNewContext("gc");

describe("countRetained", () => {
  it("waits for references that asynchronous work releases later", async () => {
    const pending = [];
    // Released after the first collection, as a cancelled calculation would.
    const release = setTimeout(() => pending.splice(0), 100);
    const retained = await countRetained(gc, () => {
      const object = {};
      pending.push(object);
      return object;
    }, { count: 5 });
    clearTimeout(release);
    expect(retained).toBe(0);
  });

  it("returns zero when nothing else references the objects", async () => {
    expect(await countRetained(gc, () => ({ payload: new Array(100).fill(0) }), { count: 5 })).toBe(0);
  });

  it("counts objects that something still references", async () => {
    const leaked = [];
    const retained = await countRetained(gc, () => {
      const object = {};
      leaked.push(object);
      return object;
    }, { count: 5, deadlineMs: 50 });
    expect(retained).toBe(5);
    expect(leaked).toHaveLength(5);
  });

  it("detects callbacks kept by an unsubscribe that does not remove them", async () => {
    const listeners = new Set();
    const subscribe = (callback) => {
      listeners.add(callback);
      return () => {};
    };
    const retained = await countRetained(gc, () => {
      const callback = () => {};
      subscribe(callback)();
      return callback;
    }, { count: 5, deadlineMs: 50 });
    expect(retained).toBe(5);
    expect(listeners.size).toBe(5);
  });
});

import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

import { countRetained } from "./memory.mjs";

// Exposes the garbage collector inside the test process, as --expose-gc would.
setFlagsFromString("--expose-gc");
const gc = runInNewContext("gc");

describe("countRetained", () => {
  it("returns zero when nothing else references the objects", async () => {
    expect(await countRetained(gc, () => ({ payload: new Array(100).fill(0) }), 5)).toBe(0);
  });

  it("counts objects that something still references", async () => {
    const leaked = [];
    const retained = await countRetained(gc, () => {
      const object = {};
      leaked.push(object);
      return object;
    }, 5);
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
    }, 5);
    expect(retained).toBe(5);
    expect(listeners.size).toBe(5);
  });
});

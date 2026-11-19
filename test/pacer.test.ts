import { describe, expect, it } from "vitest";
import { Pacer } from "../src/core/pacer";

describe("Pacer", () => {
  it("spaces callers by the interval, FIFO", async () => {
    let now = 1000;
    const slept: number[] = [];
    const p = new Pacer(1100, () => now, async (ms) => void slept.push(ms));
    expect(await p.slot()).toBe(0);
    expect(await p.slot()).toBe(1100);
    expect(await p.slot()).toBe(2200);
    now += 5000;
    expect(await p.slot()).toBe(0);
    expect(slept).toEqual([1100, 2200]);
  });
  it("backoff delays the next slot", async () => {
    let now = 0;
    const p = new Pacer(1000, () => now, async () => {});
    p.backoff(5000);
    expect(p.queueDelay()).toBe(5000);
    expect(await p.slot()).toBe(5000);
  });
});

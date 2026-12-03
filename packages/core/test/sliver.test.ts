import { describe, expect, it } from "vitest";
import { keptRanges } from "../src/compile.js";

const cut = { tailPadUs: 0, headPadUs: 0 } as never;
const clip = (removed: [number, number][]) =>
  ({ sourceInUs: 76_443_741, sourceOutUs: 164_251_000, speed: 1.1, removed: removed.map(([startUs, endUs], i) => ({ id: `r${i}`, startUs, endUs, pad: false })) }) as never;

describe("kept ranges", () => {
  it("drops a piece shorter than a frame left between a cut and the clip end", () => {
    const kept = keptRanges(clip([[159_870_000, 164_250_000]]), cut);
    expect(kept.at(-1)![1]).toBe(159_870_000);
  });
  it("drops a sliver between two cuts but keeps real pieces", () => {
    const kept = keptRanges(clip([[100_000_000, 101_000_000], [101_010_000, 102_000_000]]), cut);
    expect(kept).toEqual([[76_443_741, 100_000_000], [102_000_000, 164_251_000]]);
  });
});

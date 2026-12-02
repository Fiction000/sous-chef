import { describe, expect, it } from "vitest";
import { applyTransaction, createProject, proposedRanges, type Clip, type Op, type Project, type Proposal } from "@sous-chef/core";
import { usableOps } from "../src/proposals.js";

const S = 1_000_000;
let n = 0;
const run = (p: Project, ...ops: Op[]) => applyTransaction(p, { id: `t${++n}`, baseRevision: p.revision, by: "user", summary: "t", ops }, { newId: (x) => `${x}${++n}` }).project;
const media = { op: "media.add", media: { id: "a", path: "/raw/a.mp4", kind: "video", durationUs: 100 * S, probe: { hasVideo: true, hasAudio: true, width: 1920, height: 1080, fps: 30 } } } as Op;
const cut = (a: number, b: number): Op => ({ op: "range.remove", clipId: "c1", startUs: a * S, endUs: b * S, why: "filler", pad: false }) as Op;
const proposal = (items: [string, number, number][]): Proposal => ({ id: "p1", by: "user", summary: "Rough cut", createdAt: "x", baseRevision: 0, items: items.map(([id, a, b]) => ({ id, kind: "filler", label: id, mediaId: "a", savedUs: (b - a) * S, ops: [cut(a, b)] })) });
const removed = (p: Project, id: string) => (p.items[id] as Clip).removed.map((r) => [r.startUs / S, r.endUs / S]);

describe("a rough cut answered after the clip was split", () => {
  it("puts every cut on the piece that holds it now, splitting a cut that spans the split", () => {
    let p = run(createProject(), media, { op: "clip.add", trackId: "main", mediaId: "a", id: "c1" } as Op);
    const rc = proposal([["s1", 10, 12], ["s2", 49, 52], ["s3", 70, 72], ["s4", 90, 91]]);
    // Split at 50 s, then cut 80–95 s out of the second half and delete it.
    p = run(p, { op: "clip.split", clipId: "c1", atSourceUs: 50 * S, newId: "c2" } as Op);
    p = run(p, { op: "clip.split", clipId: "c2", atSourceUs: 80 * S, newId: "c3" } as Op);
    p = run(p, { op: "clip.remove", clipId: "c3" } as Op);
    const { ops, used, skipped } = usableOps(p, rc);
    expect(used).toBe(3);
    expect(skipped).toBe(1); // s4 is in footage that was deleted
    p = run(p, ...ops);
    expect(removed(p, "c1")).toEqual([[10, 12], [49, 50]]);
    expect(removed(p, "c2")).toEqual([[50, 52], [70, 72]]);
  });
  it("shows the pending cuts on both pieces in the transcript", () => {
    let p = run(createProject(), media, { op: "clip.add", trackId: "main", mediaId: "a", id: "c1" } as Op);
    p = run(p, { op: "clip.split", clipId: "c1", atSourceUs: 50 * S, newId: "c2" } as Op);
    const ranges = proposedRanges([proposal([["s1", 10, 12], ["s3", 70, 72]])], new Set(), p);
    expect(ranges.get("c1")?.map((r) => r.id)).toEqual(["s1"]);
    expect(ranges.get("c2")?.map((r) => r.id)).toEqual(["s3"]);
  });
});

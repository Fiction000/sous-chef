import { describe, expect, it } from "vitest";
import { applyTransaction, captureTemplate, compile, createProject, sourceToTimeline, type Op, type Project, type Zoom } from "../src/index";

const S = 1_000_000;
let n = 0;
const apply = (p: Project, ops: Op[]) => applyTransaction(p, { id: `t${++n}`, baseRevision: p.revision, by: "user", summary: "", ops }, { newId: (x) => `${x}${++n}` }).project;
const video = (id: string, s: number) => ({ op: "media.add" as const, media: { id, path: `${id}.mp4`, kind: "video" as const, durationUs: s * S, probe: { hasVideo: true, hasAudio: true } } });

describe("templates keep zooms", () => {
  it("saves a zoom that starts in the stretch and puts it on whatever footage is where it is inserted", () => {
    const made = apply(createProject(), [
      video("take", 30),
      { op: "clip.add", trackId: "main", mediaId: "take", id: "c1" },
      { op: "zoom.add", mediaId: "take", startUs: 10 * S, endUs: 14 * S, rect: [0.1, 0.1, 0.4, 0.4] } as never,
      { op: "overlay.add", kind: "text", text: "Look here", startUs: 10 * S, durationUs: 2 * S, id: "o1" } as never,
    ]);
    const cap = captureTemplate(made, 9 * S, 15 * S, "Zoom bit");
    expect(cap.body.zooms).toEqual([{ startUs: 1 * S, endUs: 5 * S, rect: [0.1, 0.1, 0.4, 0.4], inUs: null, outUs: null, maxScale: null }]);
    expect(cap.contents).toBe("1 text, 1 zoom");

    let other = apply(createProject(), [video("take2", 60), { op: "clip.add", trackId: "main", mediaId: "take2", id: "m1" }]);
    other = apply(other, [{ op: "template.insert", template: cap.body, atUs: 40 * S }]);
    const zooms = Object.values(other.items).filter((i): i is Zoom => i.type === "zoom");
    expect(zooms.map((z) => [z.mediaId, z.startUs, z.endUs])).toEqual([["take2", 41 * S, 45 * S]]);
    expect(sourceToTimeline(compile(other), "take2", zooms[0]!.startUs)).toBe(41 * S);
  });

  it("can save a stretch that only has a zoom in it", () => {
    const made = apply(createProject(), [video("take", 30), { op: "clip.add", trackId: "main", mediaId: "take", id: "c1" }, { op: "zoom.add", mediaId: "take", startUs: 5 * S, endUs: 8 * S, rect: [0, 0, 0.5, 0.5] } as never]);
    const cap = captureTemplate(made, 4 * S, 9 * S, "Just a zoom");
    expect(cap.contents).toBe("1 zoom");
    const other = apply(apply(createProject(), [video("b", 20), { op: "clip.add", trackId: "main", mediaId: "b", id: "m1" }]), [{ op: "template.insert", template: cap.body, atUs: 2 * S }]);
    expect(Object.values(other.items).filter((i) => i.type === "zoom").map((z) => [z.startUs, z.endUs])).toEqual([[3 * S, 6 * S]]);
  });
});

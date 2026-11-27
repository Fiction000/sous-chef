import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { applyTransaction, createProject, type Clip, type Op, type Project, type Transcript } from "@sous-chef/core";
import { answerRoughCut, footageState, recordRoughCut, roughCutMemory, sortByMemory } from "../src/lessons.js";
import { numberedChunks } from "../src/retakes.js";
import { sequence } from "@sous-chef/core";

const S = 1_000_000;
let n = 0;
const opts = { newId: (p: string) => `${p}${++n}` };
const run = (p: Project, ...ops: Op[]) => applyTransaction(p, { id: `t${++n}`, baseRevision: p.revision, by: "user", summary: "t", ops }, opts).project;
const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(path.join(os.tmpdir(), "sous-memory-"));
  dirs.push(d);
  return d;
};
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const words = (prefix: string) => "so um today we will uh look at the new the new plugin and then we install it now".split(" ").map((text, i) => ({ id: `${prefix}${i}`, text, startUs: i * S, endUs: i * S + 0.8 * S }));
const t = (prefix: string): Transcript => ({ schema: 1, engine: "t", model: "t", silences: [], words: words(prefix) });
const media = (id: string) => ({ op: "media.add", media: { id, path: `/raw/${id}.mp4`, kind: "video", durationUs: 20 * S, probe: { hasVideo: true, hasAudio: true, width: 1920, height: 1080, fps: 30 } } }) as Op;
const cut = (clipId: string, a: number, b: number, why = "filler"): Op => ({ op: "range.remove", clipId, startUs: a * S, endUs: b * S, why, pad: false }) as Op;
const item = (id: string, kind: string, op: Op) => ({ id, kind, label: id, ops: [op] });

describe("rough cuts remember earlier ones", () => {
  it("does not suggest again what the owner skipped or put back, and keeps the rest", async () => {
    const dir = tmp();
    let p = run(createProject(), media("a"), { op: "clip.add", trackId: "main", mediaId: "a", id: "c1" });
    const first = [item("s1", "filler", cut("c1", 1, 2)), item("s2", "filler", cut("c1", 5, 6)), item("s3", "retake", cut("c1", 8, 11, "retake"))];
    await recordRoughCut(dir, p, { id: "r1", createdAt: "2026-11-27T00:00:00Z", summary: "Rough cut: 3", items: first });
    // Accept s1 and s2, skip s3; then put s1 back.
    await answerRoughCut(dir, "r1", { accepted: ["s1", "s2"] });
    p = run(p, first[0]!.ops[0]!, first[1]!.ops[0]!);
    const um = (p.items.c1 as Clip).removed.find((r) => r.startUs === 1 * S)!;
    p = run(p, { op: "range.restore", clipId: "c1", rangeIds: [um.id] });

    const mem = await roughCutMemory(dir, p, []);
    // The same cuts offered again, slightly shifted, plus a new one.
    const again = [item("n1", "filler", cut("c1", 1.1, 1.9)), item("n2", "retake", cut("c1", 8, 10.5, "retake")), item("n3", "filler", cut("c1", 14, 15))];
    const r = sortByMemory(p, again, mem, false);
    expect(r.items.map((i) => i.id)).toEqual(["n3"]);
    expect(r.declined).toBe(2);
  });

  it("goes over only footage added after a rough cut, and says when there is new and old", async () => {
    const dir = tmp();
    let p = run(createProject(), media("a"), { op: "clip.add", trackId: "main", mediaId: "a", id: "c1" });
    const transcripts = { a: t("a"), b: t("b") };
    let mem = await roughCutMemory(dir, p, []);
    expect(footageState(p, mem, transcripts)).toEqual({ fresh: true, old: false });

    await recordRoughCut(dir, p, { id: "r1", createdAt: "2026-11-27T00:00:00Z", summary: "Rough cut: 1", items: [item("s1", "filler", cut("c1", 1, 2))] });
    await answerRoughCut(dir, "r1", { accepted: null });
    p = run(p, cut("c1", 1, 2), media("b"), { op: "clip.add", trackId: "main", mediaId: "b", id: "c2" });
    mem = await roughCutMemory(dir, p, []);
    expect(footageState(p, mem, transcripts)).toEqual({ fresh: true, old: true });

    const offered = [item("o1", "filler", cut("c1", 5, 6)), item("o2", "filler", cut("c2", 5, 6)), { id: "z1", kind: "zoom", label: "z", ops: [{ op: "zoom.add", mediaId: "a", startUs: 3 * S, endUs: 4 * S, rect: { x: 0, y: 0, w: 0.5, h: 0.5 } } as Op] }];
    const newOnly = sortByMemory(p, offered, mem, true);
    expect(newOnly.items.map((i) => i.id)).toEqual(["o2"]);
    expect(newOnly.old).toBe(2);
    // Everything: the old footage is offered again, minus nothing (no turned-down cuts there).
    expect(sortByMemory(p, offered, mem, false).items.map((i) => i.id)).toEqual(["o1", "o2", "z1"]);

    // Hermes is only given the new recording's words to read.
    const seq = sequence(p, transcripts);
    const seen = (m: string, us: number) => (mem.covered[m] ?? []).some(([a, b]) => us >= a && us < b);
    const text = numberedChunks(seq, (x) => !seen(x.mediaId, (x.startUs + x.endUs) / 2)).join(" ");
    const firstB = seq.findIndex((x) => x.mediaId === "b");
    expect(text).toMatch(new RegExp(`(^| )${firstB}:so`));
    expect(text).not.toMatch(/(^| )0:so/);
  });

  it("does not count an unanswered rough cut as gone over", async () => {
    const dir = tmp();
    const p = run(createProject(), media("a"), { op: "clip.add", trackId: "main", mediaId: "a", id: "c1" });
    await recordRoughCut(dir, p, { id: "r1", createdAt: "2026-11-27T00:00:00Z", summary: "Rough cut: 1", items: [item("s1", "filler", cut("c1", 1, 2))] });
    await answerRoughCut(dir, "r1", "replaced");
    const mem = await roughCutMemory(dir, p, []);
    expect(mem.covered).toEqual({});
    expect(mem.declined).toEqual({});
  });
});

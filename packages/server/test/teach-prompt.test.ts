import { describe, expect, it } from "vitest";
import { CHAT_MAX_CHARS, LESSONS_DESCRIPTION, teachPrompt } from "../src/lessons.js";

describe("teachPrompt", () => {
  it("puts the report text in the message, so Hermes needs no file read", () => {
    const md = "# Demo: how the rough cut was finished\n- in a.mp4 at 0:25: \"so. [uh?] I'm gonna\"";
    const p = teachPrompt([{ name: "Demo", path: "D:/x/Demo.sous/learning/report.md", findings: 19, markdown: md }]);
    expect(p).toContain("===== REPORT: Demo =====");
    expect(p).toContain("[uh?] I'm gonna");
    expect(p).toContain("Demo (19 things I changed)");
    expect(p).not.toContain("read_file");
  });
  it("falls back to the file when there is no text, and cuts very long reports short", () => {
    expect(teachPrompt([{ name: "A", path: "p/report.md", findings: 1 }])).toContain("read it with read_file");
    const long = teachPrompt([{ name: "B", path: "q/report.md", findings: 2, markdown: "x".repeat(40000) }]);
    expect(long).toContain("Report cut short here. The full report is in q/report.md");
    expect(long.length).toBeLessThan(20000);
  });
  it("asks for a skill description that fits the 60-character index", () => {
    expect(LESSONS_DESCRIPTION.length).toBeLessThanOrEqual(60);
    expect(teachPrompt([{ name: "C", path: "r", findings: 1, markdown: "m" }])).toContain(LESSONS_DESCRIPTION);
  });
  it("always fits in a chat message, even with nine long reports", () => {
    const many = Array.from({ length: 9 }, (_, k) => ({ name: `P${k}`, path: `p${k}/report.md`, findings: 40, markdown: "y".repeat(30000) }));
    expect(teachPrompt(many).length).toBeLessThan(CHAT_MAX_CHARS);
  });
});

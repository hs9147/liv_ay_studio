import { describe, expect, it } from "vitest";

import { chapterXhtml, escapeXml } from "./buildEpub";

describe("escapeXml", () => {
  it("escapes XML-significant characters", () => {
    expect(escapeXml('a & b < c > d')).toBe("a &amp; b &lt; c &gt; d");
  });
});

describe("chapterXhtml", () => {
  it("splits blank-line-separated blocks into paragraphs and escapes", () => {
    const out = chapterXhtml("제목 & 부제", "문단1\n\n문단2 <b>", "ko");
    expect(out).toContain("<h2>제목 &amp; 부제</h2>");
    expect(out).toContain("<p>문단1</p>");
    expect(out).toContain("<p>문단2 &lt;b&gt;</p>");
    expect(out).toContain('xml:lang="ko"');
  });

  it("converts single newlines to <br/>", () => {
    expect(chapterXhtml("t", "a\nb", "en")).toContain("<p>a<br/>b</p>");
  });
});

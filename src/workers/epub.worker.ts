// EPUB 직조립 빌더 (C2 — JSZip, Pandoc WASM 기각) — Web Worker 실행 (C8).
// 입력: 서버 export-snapshot (직렬화 공용 포맷) + locale + versionNo(판번호 — 버전관리 §5).
// 메시지 규약 (AD4): {type:"progress",pct} | {type:"done",blob,filename} | {type:"error",code}
import JSZip from "jszip";

interface SnapshotNode {
  node_id: string;
  type: string;
  parent_id: string | null;
  order: number;
  [key: string]: unknown;
}

interface BuildRequest {
  snapshot: { project: Record<string, unknown>; nodes: SnapshotNode[] };
  locale: string;
  versionNo: number;
  storyNodeId: string;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function pick(node: SnapshotNode, field: string, locale: string, primary: string): string {
  const map = (node[field] ?? {}) as Record<string, string>;
  return (map[locale] || map[primary] || "").trim();
}

function chapterXhtml(title: string, body: string, lang: string): string {
  const paragraphs = body
    .split(/\n{2,}/)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br/>")}</p>`)
    .join("\n");
  return `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${lang}">
<head><title>${esc(title)}</title></head>
<body><h2>${esc(title)}</h2>
${paragraphs}
</body></html>`;
}

self.onmessage = async (e: MessageEvent<BuildRequest>) => {
  try {
    const { snapshot, locale, versionNo, storyNodeId } = e.data;
    const primary = String(snapshot.project.primary_locale ?? "ko");
    const nodes = snapshot.nodes;
    const story = nodes.find((n) => n.node_id === storyNodeId && n.type === "story");
    if (!story) throw new Error("STORY_NOT_FOUND");

    const title = pick(story, "title_i18n", locale, primary) || "Untitled";
    const world = nodes.find((n) => n.node_id === story.world_ref);
    const scenes = nodes
      .filter((n) => n.type === "scene" && n.parent_id === storyNodeId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    const zip = new JSZip();
    zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
    zip.file(
      "META-INF/container.xml",
      `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`,
    );

    const chapters: { id: string; file: string; title: string }[] = [];
    if (world) {
      const lore = pick(world, "lore_text_i18n", locale, primary);
      if (lore) {
        chapters.push({ id: "intro", file: "intro.xhtml", title: pick(world, "name_i18n", locale, primary) || "Prologue" });
        zip.file("OEBPS/intro.xhtml", chapterXhtml(chapters[0].title, lore, locale));
      }
    }
    scenes.forEach((sc, i) => {
      const chTitle = pick(sc, "title_i18n", locale, primary) || `${i + 1}`;
      const file = `ch${i + 1}.xhtml`;
      chapters.push({ id: `ch${i + 1}`, file, title: chTitle });
      zip.file(`OEBPS/${file}`, chapterXhtml(chTitle, pick(sc, "text_i18n", locale, primary), locale));
      (self as unknown as Worker).postMessage({ type: "progress", pct: Math.round(((i + 1) / scenes.length) * 80) });
    });

    const nav = `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>${esc(title)}</title></head>
<body><nav epub:type="toc"><ol>
${chapters.map((c) => `<li><a href="${c.file}">${esc(c.title)}</a></li>`).join("\n")}
</ol></nav></body></html>`;
    zip.file("OEBPS/nav.xhtml", nav);

    const uid = `livay-studio:${snapshot.project.project_id}:${storyNodeId}:${locale}`;
    const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="pub-id">${esc(uid)}</dc:identifier>
<dc:title>${esc(title)}</dc:title>
<dc:language>${locale}</dc:language>
<dc:description>${esc(pick(story, "synopsis_i18n", locale, primary))}</dc:description>
<meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, "Z")}</meta>
<meta property="belongs-to-collection">Liv-ay Studio v${versionNo}</meta>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
${chapters.map((c) => `<item id="${c.id}" href="${c.file}" media-type="application/xhtml+xml"/>`).join("\n")}
</manifest>
<spine>
${chapters.map((c) => `<itemref idref="${c.id}"/>`).join("\n")}
</spine>
</package>`;
    zip.file("OEBPS/content.opf", opf);

    (self as unknown as Worker).postMessage({ type: "progress", pct: 90 });
    const blob = await zip.generateAsync({ type: "blob", mimeType: "application/epub+zip" });
    (self as unknown as Worker).postMessage({
      type: "done",
      blob,
      filename: `${title}_${locale}_v${versionNo}.epub`,
    });
  } catch (err) {
    (self as unknown as Worker).postMessage({
      type: "error",
      code: err instanceof Error ? err.message : "EPUB_BUILD_FAILED",
    });
  }
};

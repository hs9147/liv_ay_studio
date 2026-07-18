// EPUB 직조립 (JSZip) — Work 노드 → EPUB. 단일 언어 MVP(원문). 서버 업로드 없음(클라 익스포트).
import JSZip from "jszip";

export const escapeXml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function chapterXhtml(title: string, body: string, lang: string): string {
  const paragraphs = body
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => `<p>${escapeXml(p).replace(/\n/g, "<br/>")}</p>`)
    .join("\n");
  return `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${lang}">
<head><title>${escapeXml(title)}</title></head>
<body><h2>${escapeXml(title)}</h2>
${paragraphs}
</body></html>`;
}

export interface EpubChapter {
  title: string;
  text: string;
}

export async function buildEpub(opts: {
  title: string;
  synopsis?: string;
  chapters: EpubChapter[];
  locale: string;
  version: number;
}): Promise<Blob> {
  const { title, synopsis = "", chapters, locale, version } = opts;
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`,
  );

  const items = chapters.map((c, i) => ({ id: `ch${i + 1}`, file: `ch${i + 1}.xhtml`, title: c.title || `${i + 1}` }));
  items.forEach((it, i) => {
    zip.file(`OEBPS/${it.file}`, chapterXhtml(it.title, chapters[i].text, locale));
  });

  zip.file(
    "OEBPS/nav.xhtml",
    `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>${escapeXml(title)}</title></head>
<body><nav epub:type="toc"><ol>
${items.map((c) => `<li><a href="${c.file}">${escapeXml(c.title)}</a></li>`).join("\n")}
</ol></nav></body></html>`,
  );

  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="pub-id">livay-studio:${escapeXml(title)}:${locale}:v${version}</dc:identifier>
<dc:title>${escapeXml(title)}</dc:title>
<dc:language>${locale}</dc:language>
<dc:description>${escapeXml(synopsis)}</dc:description>
<meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, "Z")}</meta>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
${items.map((c) => `<item id="${c.id}" href="${c.file}" media-type="application/xhtml+xml"/>`).join("\n")}
</manifest>
<spine>
${items.map((c) => `<itemref idref="${c.id}"/>`).join("\n")}
</spine>
</package>`,
  );

  return zip.generateAsync({ type: "blob", mimeType: "application/epub+zip" });
}

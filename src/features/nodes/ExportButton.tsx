// 전자책 내보내기 — EPUB(워커 조립)과 인쇄 뷰(PDF)를 locale마다 하나씩.
//
// 작품 편집 화면과 전자책 목록 두 곳에서 쓴다. **구현은 여기 하나다** — 같은 산출물을
// 두 자리에서 따로 만들면 판번호나 챕터 순서가 갈린다.
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { api } from "../../shared/api/client";
import { StudioNode } from "./useNodes";

type TranslationLayer = Record<string, Record<string, { text?: string; summary?: string }>>;

export function ExportButton({ work }: { work: StudioNode }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const translations = (work.translations as TranslationLayer | undefined) ?? {};
  const locales = ["ko", ...Object.keys(translations)];

  const exportLocale = async (locale: string) => {
    setBusy(true);
    setFailed(false);
    try {
      const refs = (work.refs as { node_id: string }[] | undefined) ?? [];
      const nodes = await Promise.all(refs.map((r) => api<StudioNode>(`/api/v1/studio/nodes/${r.node_id}`)));
      const chapters = nodes
        .filter((n) => n.type === "scene")
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map((n) => {
          const tr = locale === "ko" ? undefined : translations[locale]?.[n.node_id];
          return { title: (n.title as string) ?? "", text: tr?.text ?? (n.text as string) ?? "" };
        });
      const opts = {
        title: (work.title as string) || t("nodes.untitled"),
        synopsis: work.synopsis as string | undefined,
        chapters,
        locale,
        version: work.version,
      };
      const blob = await new Promise<Blob>((resolve, reject) => {
        const worker = new Worker(new URL("./epub.worker.ts", import.meta.url), { type: "module" });
        worker.onmessage = (ev: MessageEvent<{ ok: boolean; blob?: Blob }>) => {
          worker.terminate();
          if (ev.data.ok && ev.data.blob) resolve(ev.data.blob);
          else reject(new Error("EPUB_BUILD_FAILED"));
        };
        worker.postMessage(opts);
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(work.title as string) || "studio"}_${locale}_v${work.version}.epub`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="export-locales">
      {locales.map((loc) => (
        <span key={loc} className="export-row">
          <button type="button" disabled={busy} onClick={() => exportLocale(loc)}>
            {t("export.epubLocale", { locale: loc })}
          </button>
          <button
            type="button"
            onClick={() => window.open(`/print/${work.node_id}?locale=${loc}`, "_blank")}
          >
            {t("export.pdf", { locale: loc })}
          </button>
        </span>
      ))}
      {failed && <p role="alert">{t("export.failed")}</p>}
    </div>
  );
}

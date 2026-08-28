// PDF 익스포트 (Paged.js 조판 + 브라우저 인쇄 → "PDF로 저장"). /print/:workId?locale=ko
import { Previewer } from "pagedjs";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useSearchParams } from "react-router-dom";

import { api } from "../../shared/api/client";
import { StudioNode } from "./useNodes";

const PRINT_CSS = `
@page { size: A5; margin: 18mm; }
body { font-family: serif; }
h1 { font-size: 2em; text-align: center; }
.chapter { break-before: page; }
.chapter h2 { font-size: 1.4em; }
p { line-height: 1.7; text-indent: 1em; margin: 0 0 0.3em; }`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function PrintPage() {
  const { t } = useTranslation();
  const { workId = "" } = useParams();
  const [params] = useSearchParams();
  const locale = params.get("locale") ?? "ko";
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const work = await api<StudioNode>(`/api/v1/studio/nodes/${workId}`);
        const refs = (work.refs as { node_id: string }[] | undefined) ?? [];
        const nodes = await Promise.all(refs.map((r) => api<StudioNode>(`/api/v1/studio/nodes/${r.node_id}`)));
        // 번역 본문은 노드 응답에 없다 — 이 화면이 쓰는 locale 하나만 받아 온다.
        const entries =
          locale === "ko"
            ? {}
            : (
                await api<{ entries: Record<string, { text?: string }> }>(
                  `/api/v1/studio/nodes/${workId}/translations/${locale}`,
                )
              ).entries;
        const scenes = nodes.filter((n) => n.type === "scene").sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

        const html =
          `<h1>${esc((work.title as string) || t("nodes.untitled"))}</h1>` +
          scenes
            .map((n, i) => {
              const tr = entries[n.node_id];
              const body = tr?.text ?? (n.text as string) ?? "";
              const paras = body
                .split(/\n{2,}/)
                .filter((p) => p.trim())
                .map((p) => `<p>${esc(p)}</p>`)
                .join("");
              return `<section class="chapter"><h2>${esc((n.title as string) || String(i + 1))}</h2>${paras}</section>`;
            })
            .join("");

        if (cancelled || !ref.current) return;
        await new Previewer().preview(html, [PRINT_CSS], ref.current);
        if (!cancelled) setReady(true);
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [workId, locale, t]);

  return (
    <section className="print-page">
      {error && <p role="alert">{t("export.failed")}</p>}
      {ready && (
        <button type="button" className="print-btn" onClick={() => window.print()}>
          {t("export.pdf", { locale })}
        </button>
      )}
      <div ref={ref} className="print-target" />
    </section>
  );
}

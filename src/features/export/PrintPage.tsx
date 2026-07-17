// PDF 익스포트 (C3 확정: Paged.js 조판 + 브라우저 인쇄 엔진 → "PDF로 저장").
// /projects/:projectId/print/:storyNodeId?locale=ko 로 열리는 전용 인쇄 뷰.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useSearchParams } from "react-router-dom";

import { api } from "../../shared/api/client";

interface SnapshotNode {
  node_id: string;
  type: string;
  parent_id: string | null;
  order: number;
  [key: string]: unknown;
}

interface Snapshot {
  project: Record<string, unknown>;
  nodes: SnapshotNode[];
  version_no: number;
}

function pick(node: SnapshotNode, field: string, locale: string, primary: string): string {
  const map = (node[field] ?? {}) as Record<string, string>;
  return (map[locale] || map[primary] || "").trim();
}

export function PrintPage() {
  const { t } = useTranslation();
  const { projectId = "", storyNodeId = "" } = useParams();
  const [params] = useSearchParams();
  const locale = params.get("locale") ?? "ko";
  const [error, setError] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const snapshot = await api<Snapshot>(
          `/api/v1/studio/projects/${projectId}/export-snapshot`,
        );
        if (cancelled || !containerRef.current) return;
        const primary = String(snapshot.project.primary_locale ?? "ko");
        const story = snapshot.nodes.find(
          (n) => n.node_id === storyNodeId && n.type === "story",
        );
        if (!story) throw new Error("STORY_NOT_FOUND");
        const world = snapshot.nodes.find((n) => n.node_id === story.world_ref);
        const scenes = snapshot.nodes
          .filter((n) => n.type === "scene" && n.parent_id === storyNodeId)
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

        const title = pick(story, "title_i18n", locale, primary);
        const chapters = [
          ...(world && pick(world, "lore_text_i18n", locale, primary)
            ? [{ title: pick(world, "name_i18n", locale, primary), body: pick(world, "lore_text_i18n", locale, primary) }]
            : []),
          ...scenes.map((sc, i) => ({
            title: pick(sc, "title_i18n", locale, primary) || String(i + 1),
            body: pick(sc, "text_i18n", locale, primary),
          })),
        ];

        const source = document.createElement("div");
        source.innerHTML = `<h1>${title}</h1><p class="edition">v${snapshot.version_no} · ${locale}</p>` +
          chapters
            .map(
              (c) =>
                `<section class="chapter"><h2>${c.title}</h2>${c.body
                  .split(/\n{2,}/)
                  .map((p) => `<p>${p.replace(/\n/g, "<br/>")}</p>`)
                  .join("")}</section>`,
            )
            .join("");

        const { Previewer } = await import("pagedjs");
        await new Previewer().preview(
          source.innerHTML,
          [{ _: "@page { size: A5; margin: 18mm 15mm; } .chapter { break-before: page; } h1 { text-align: center; margin-top: 30%; } .edition { text-align: center; opacity: .6; }" }],
          containerRef.current,
        );
        if (!cancelled) window.print();
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId, storyNodeId, locale]);

  if (error) return <p role="alert">{t("export.failed")}</p>;
  return <div ref={containerRef} className="print-root" />;
}

// VN 프리뷰 플레이어 — 초안 노드를 발행 전 씬 단위로 플레이-테스트 (결정 27 Phase 1).
// 씬 순서대로 진행하며 배경·본문·등장인물(그 시점 E9 상태/관계)을 보여준다.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";

import { api } from "../../shared/api/client";
import { deriveStateAt } from "./preview";
import { StudioNode, nodeLabel } from "./useNodes";

interface RelVals {
  affection?: number;
  hostility?: number;
  trust?: number;
  fear?: number;
}

export function PreviewPlayer() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { workId = "" } = useParams();
  const [nodes, setNodes] = useState<StudioNode[] | null>(null);
  const [work, setWork] = useState<StudioNode | null>(null);
  const [error, setError] = useState(false);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const w = await api<StudioNode>(`/api/v1/studio/nodes/${workId}`);
        const refs = (w.refs as { node_id: string }[] | undefined) ?? [];
        const fetched = await Promise.all(refs.map((r) => api<StudioNode>(`/api/v1/studio/nodes/${r.node_id}`)));
        if (!cancelled) {
          setWork(w);
          setNodes(fetched);
        }
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [workId]);

  if (error) {
    return (
      <div className="centered-screen">
        <p role="alert">{t("preview.loadError")}</p>
        <button type="button" onClick={() => navigate(`/nodes/${workId}`)}>{t("common.retry")}</button>
      </div>
    );
  }
  if (!nodes || !work) return <p>{t("common.loading")}</p>;

  const scenes = nodes.filter((n) => n.type === "scene").sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const charById = new Map(nodes.filter((n) => n.type === "character").map((c) => [c.node_id, c]));
  const world = nodes.find((n) => n.type === "world");

  if (scenes.length === 0) {
    return (
      <section className="preview-player">
        <button type="button" onClick={() => navigate(`/nodes/${workId}`)}>{nodeLabel(work) || t("nodes.untitled")}</button>
        <p>{t("preview.noScenes")}</p>
      </section>
    );
  }

  const scene = scenes[Math.min(idx, scenes.length - 1)];
  const sceneOrder = scene.order ?? idx;
  const present = ((scene.character_refs as string[] | undefined) ?? [])
    .map((id) => charById.get(id))
    .filter((c): c is StudioNode => Boolean(c));

  return (
    <section className="preview-player">
      <header className="preview-head">
        <button type="button" onClick={() => navigate(`/nodes/${workId}`)}>{nodeLabel(work) || t("nodes.untitled")}</button>
        <span>{t("preview.scene", { n: idx + 1, total: scenes.length })}</span>
      </header>

      {world && (
        <p className="preview-bg">
          {t("preview.backgroundLabel")}: {String(world.era ?? "")} {String(world.description ?? "")}
        </p>
      )}

      <section className="preview-scene">
        <h2>{String(scene.title ?? "")}</h2>
        <p className="preview-text">{String(scene.text ?? "")}</p>
      </section>

      {present.length > 0 && (
        <section className="preview-characters">
          <h3>{t("preview.characters")}</h3>
          <ul>
            {present.map((c) => {
              const state = deriveStateAt(c, sceneOrder);
              const rels = (state.relationships as Record<string, RelVals> | undefined) ?? {};
              return (
                <li key={c.node_id}>
                  <strong>{nodeLabel(c) || c.node_id}</strong>
                  {Object.entries(rels).map(([targetId, v]) => (
                    <span key={targetId} className="rel">
                      {" · "}
                      {nodeLabel(charById.get(targetId) ?? ({} as StudioNode)) || targetId}
                      {`: ${t("variables.affection")} ${v.affection ?? 0} / ${t("variables.hostility")} ${v.hostility ?? 0}`}
                    </span>
                  ))}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <nav className="preview-nav">
        <button type="button" disabled={idx === 0} onClick={() => setIdx((i) => i - 1)}>
          {t("preview.prev")}
        </button>
        <button type="button" disabled={idx >= scenes.length - 1} onClick={() => setIdx((i) => i + 1)}>
          {t("preview.next")}
        </button>
      </nav>
    </section>
  );
}

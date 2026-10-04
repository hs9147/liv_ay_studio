// VN 프리뷰 플레이어 — 초안 노드를 발행 전 씬 단위로 플레이-테스트 (결정 27 Phase 1).
// 씬 순서대로 진행하며 배경·본문·등장인물(그 시점 E9 상태/관계)을 보여준다.
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";

import { api } from "../../shared/api/client";
import { deriveStateAt } from "./preview";
import { VnPlaytestPanel } from "./VnPlaytestPanel";
import { StudioNode, idsIn, nodeLabel, refIds, workScenes } from "./useNodes";

interface RelVals {
  affection?: number;
  hostility?: number;
  trust?: number;
  fear?: number;
}

// 목록은 참조 관계를 찾는 데 쓰고, 선택된 노드의 본문은 개별 GET으로 읽는다.
async function loadPreview(workId: string) {
  const [work, all] = await Promise.all([
    api<StudioNode>(`/api/v1/studio/nodes/${workId}`),
    api<StudioNode[]>("/api/v1/studio/nodes"),
  ]);
  const scenes = workScenes(work, all);
  const ids = new Set([
    ...refIds(work), ...scenes.map((scene) => scene.node_id),
    ...scenes.flatMap((scene) => idsIn(scene.character_refs)),
  ]);
  const nodes = await Promise.all([...ids].map((id) => api<StudioNode>(`/api/v1/studio/nodes/${id}`)));
  return { work, nodes };
}

export function PreviewPlayer() {
  const { workId = "" } = useParams();
  return <WorkPreview key={workId} workId={workId} />;
}

function WorkPreview({ workId }: { workId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [idx, setIdx] = useState(0);
  const preview = useQuery({
    queryKey: ["preview", workId], queryFn: () => loadPreview(workId), retry: false,
  });

  if (preview.isError) {
    return (
      <div className="centered-screen">
        <p role="alert">{t("preview.loadError")}</p>
        <button type="button" onClick={() => void preview.refetch()}>{t("common.retry")}</button>
      </div>
    );
  }
  if (!preview.data) return <p>{t("common.loading")}</p>;
  const { nodes, work } = preview.data;

  const scenes = workScenes(work, nodes);
  const charById = new Map(nodes.filter((n) => n.type === "character").map((c) => [c.node_id, c]));
  const world = nodes.find((n) => n.type === "world");

  if (scenes.length === 0) {
    return (
      <section className="preview-player">
        <button type="button" onClick={() => navigate(`/nodes/${workId}`)}>{nodeLabel(work) || t("nodes.untitled")}</button>
        <p>{t("preview.noScenes")}</p>
        <VnPlaytestPanel workId={workId} />
      </section>
    );
  }

  const scene = scenes[Math.min(idx, scenes.length - 1)];
  const sceneOrder = scene.order ?? idx;
  const present = idsIn(scene.character_refs)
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
      <VnPlaytestPanel workId={workId} />
    </section>
  );
}

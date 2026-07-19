// 노드 목록 + 생성 + 원문 추출 온램프 (노드 그래프 v3.0).
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { ApiError } from "../../shared/api/client";
import { AssetPanel } from "./AssetPanel";
import { computeOrder } from "./reorder";
import {
  NodeType,
  StudioNode,
  nodeLabel,
  useCreateNode,
  useDeleteNode,
  useExtract,
  useNodes,
  useSaveNode,
} from "./useNodes";

const TYPES: NodeType[] = ["work", "character", "event", "scene", "world", "asset"];

function ExtractPanel() {
  const { t } = useTranslation();
  const extract = useExtract();
  const [context, setContext] = useState("");
  const disabled = context.trim().length < 100 || extract.isPending;

  return (
    <section className="panel">
      <h3>{t("extract.title")}</h3>
      <p>{t("extract.description")}</p>
      <textarea
        value={context}
        onChange={(e) => setContext(e.target.value)}
        placeholder={t("extract.placeholder")}
        rows={5}
      />
      <button type="button" disabled={disabled} onClick={() => extract.mutate({ context })}>
        {extract.isPending ? t("extract.running") : t("extract.run")}
      </button>
      {extract.isSuccess && <p role="status">{t("extract.done")}</p>}
      {extract.isError && <p role="alert">{t("extract.failed")}</p>}
    </section>
  );
}

export function NodeListScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<NodeType | undefined>(undefined);
  const [newType, setNewType] = useState<NodeType>("work");
  const { data, isPending, error, refetch } = useNodes(filter);
  const createNode = useCreateNode();
  const deleteNode = useDeleteNode();
  const saveNode = useSaveNode();
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const reorderable = filter !== undefined; // 단일 타입일 때만 순서 변경

  const dropOn = (target: StudioNode) => {
    if (!draggedId || !data) return;
    const order = computeOrder(data, draggedId, target.node_id);
    const dragged = data.find((n) => n.node_id === draggedId);
    if (order !== null && dragged) {
      saveNode.mutate({ nodeId: draggedId, baseUpdatedAt: dragged.updated_at, order });
    }
    setDraggedId(null);
  };

  if (error instanceof ApiError && error.code === "STUDIO_PRO_REQUIRED") {
    // ProGate는 상위 App에서 처리 — 여기선 일반 오류만
  }

  const create = async () => {
    const node = await createNode.mutateAsync({ type: newType, data: {} });
    navigate(`/nodes/${node.node_id}`);
  };

  const remove = (node: StudioNode) => {
    deleteNode.mutate(node.node_id, {
      onError: (e) => {
        if (e instanceof ApiError && e.code === "STUDIO_NODE_REFERENCED") {
          window.alert(t("editor.deleteBlocked"));
        }
      },
    });
  };

  return (
    <main className="node-list">
      <ExtractPanel />
      <AssetPanel />

      <section className="panel">
        <h2>{t("nodes.title")}</h2>

        <div className="filter-tabs">
          <button type="button" aria-pressed={!filter} onClick={() => setFilter(undefined)}>
            {t("nodes.filterAll")}
          </button>
          {TYPES.map((ty) => (
            <button key={ty} type="button" aria-pressed={filter === ty} onClick={() => setFilter(ty)}>
              {t(`editor.type.${ty}`)}
            </button>
          ))}
        </div>

        <div className="new-node">
          <select value={newType} onChange={(e) => setNewType(e.target.value as NodeType)}>
            {TYPES.map((ty) => (
              <option key={ty} value={ty}>
                {t(`editor.type.${ty}`)}
              </option>
            ))}
          </select>
          <button type="button" disabled={createNode.isPending} onClick={create}>
            {t("nodes.create")}
          </button>
        </div>

        {isPending && <p>{t("common.loading")}</p>}
        {error && (
          <p role="alert">
            {t("nodes.loadError")} <button type="button" onClick={() => refetch()}>{t("common.retry")}</button>
          </p>
        )}
        {data && data.length === 0 && <p>{t("nodes.empty")}</p>}
        {data && data.length > 0 && (
          <ul className="nodes">
            {data.map((node) => (
              <li
                key={node.node_id}
                draggable={reorderable}
                onDragStart={reorderable ? () => setDraggedId(node.node_id) : undefined}
                onDragOver={reorderable ? (e) => e.preventDefault() : undefined}
                onDrop={reorderable ? () => dropOn(node) : undefined}
              >
                <button type="button" className="node-open" onClick={() => navigate(`/nodes/${node.node_id}`)}>
                  <span className="node-type">{t(`editor.type.${node.type}`)}</span>
                  <span className="node-label">{nodeLabel(node) || t("nodes.untitled")}</span>
                  <span className="node-version">{t("nodes.version", { version: node.version })}</span>
                </button>
                <button type="button" className="node-delete" aria-label={t("editor.deleteNode")} onClick={() => remove(node)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

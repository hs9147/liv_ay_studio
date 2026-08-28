// 노드 목록 + 생성 + 원문 추출 온램프 (노드 그래프 v3.0).
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { ApiError } from "../../shared/api/client";
import { AssetPanel } from "./AssetPanel";
import { RestorePanel } from "./RestorePanel";
import { computeOrder } from "./reorder";
import {
  NodeType,
  StudioNode,
  nodeLabel,
  useCreateNode,
  useDeleteNode,
  useExtract,
  useImportCandidates,
  useImportContent,
  useNodes,
  useSaveNode,
} from "./useNodes";

const TYPES: NodeType[] = ["work", "character", "event", "scene", "world", "asset"];

/** 목록에서는 날짜만 본다 — 어느 것이 최근인지 가리는 데 시각까지는 필요 없다. */
function formatUpdated(value: unknown, locale: string): string {
  if (typeof value !== "string") return "";
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? "" : at.toLocaleDateString(locale);
}

/** work 노드의 refs — `[{node_id}]` 꼴이다. */
function refIds(node: StudioNode): string[] {
  const refs = node.refs;
  if (!Array.isArray(refs)) return [];
  return refs
    .map((r) => (typeof r === "string" ? r : (r as { node_id?: string })?.node_id))
    .filter((id): id is string => typeof id === "string");
}

/** 노드 → 그것이 속한 작품 이름.
 *
 * 자식은 작품을 가리키지 않는다 — 작품이 refs로 자식을 가리킨다. 그래서 귀속을 알려면
 * 전체 목록이 필요하고, 타입으로 거른 목록만으로는 만들 수 없다. */
function workTitles(all: StudioNode[] | undefined, untitled: string): Map<string, string> {
  const byNode = new Map<string, string>();
  for (const node of all ?? []) {
    if (node.type !== "work") continue;
    const title = nodeLabel(node) || untitled;
    byNode.set(node.node_id, title); // 작품 자신도 자기 이름으로 묶인다
    for (const id of refIds(node)) byNode.set(id, title);
  }
  return byNode;
}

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

/// 이관 — 앱에서 만든 작품을 Studio로 가져온다 (결정 5).
///
/// 이관하면 그 작품의 **앱 편집 경로가 막힌다**(A-4 마커). 되돌리는 것은 해제이고,
/// 그건 작품 편집 화면에 있다. 이미 Studio가 맡은 것은 목록에 그대로 두되 이관할 수
/// 없게 둔다 — 사라지면 작가가 자기 작품이 어디 갔는지 알 수 없다.
function ImportPanel() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: candidates, isError } = useImportCandidates();
  const importContent = useImportContent();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState(0);

  const toggle = (contentId: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(contentId)) next.add(contentId);
      return next;
    });

  // 한 건씩 부른다 — 서버 이관은 작품 단위이고, 하나가 실패해도 나머지는 들어와야 한다.
  const run = async () => {
    const ids = [...selected];
    if (!window.confirm(t("import.confirm", { count: ids.length }))) return;
    setFailed(0);
    const done: string[] = [];
    for (const id of ids) {
      try {
        const res = await importContent.mutateAsync(id);
        done.push(res.work_node_id);
      } catch {
        setFailed((n) => n + 1);
      }
    }
    setSelected(new Set());
    // 한 건만 들여왔으면 그 작품으로 데려간다. 여럿이면 목록에 남는 편이 낫다.
    if (done.length === 1 && done.length === ids.length) navigate(`/nodes/${done[0]}`);
  };

  return (
    <section className="panel import-panel">
      <h3>{t("import.title")}</h3>
      <p>{t("import.description")}</p>
      {isError && <p role="alert">{t("import.loadFailed")}</p>}
      {candidates && candidates.length === 0 && <p>{t("import.none")}</p>}
      <ul>
        {(candidates ?? []).map((c) => (
          <li key={c.content_id}>
            {c.managed_by_studio ? (
              <>
                <span>{c.title || c.content_id}</span>
                <span className="import-managed">{t("import.alreadyManaged")}</span>
              </>
            ) : (
              <label>
                <input
                  type="checkbox"
                  checked={selected.has(c.content_id)}
                  disabled={importContent.isPending}
                  onChange={() => toggle(c.content_id)}
                />
                <span>{c.title || c.content_id}</span>
              </label>
            )}
          </li>
        ))}
      </ul>
      <button
        type="button"
        disabled={selected.size === 0 || importContent.isPending}
        onClick={run}
      >
        {importContent.isPending ? t("import.running") : t("import.run", { count: selected.size })}
      </button>
      {failed > 0 && <p role="alert">{t("import.failed", { count: failed })}</p>}
    </section>
  );
}

export function NodeListScreen() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<NodeType | undefined>(undefined);
  const [newType, setNewType] = useState<NodeType>("work");
  const { data, isPending, error, refetch } = useNodes(filter);
  // 작품 귀속은 전체 목록에서만 나온다. 필터가 없을 때는 위와 같은 조회라 새 요청이 없다.
  const { data: allNodes } = useNodes();
  const workOf = useMemo(() => workTitles(allNodes, t("nodes.untitled")), [allNodes, t]);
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
    <section className="node-list">
      <ExtractPanel />
      <ImportPanel />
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
        {data && data.length === 0 && (
          <>
            <p>{t("nodes.empty")}</p>
            <RestorePanel />
          </>
        )}
        {data && data.length > 0 && (
          <table className="nodes">
            <thead>
              <tr>
                <th scope="col">{t("nodes.column.type")}</th>
                <th scope="col">{t("nodes.column.work")}</th>
                <th scope="col">{t("nodes.column.name")}</th>
                <th scope="col">{t("nodes.column.version")}</th>
                <th scope="col">{t("nodes.column.updated")}</th>
                <th scope="col">
                  <span className="visually-hidden">{t("nodes.column.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((node) => (
                <tr
                  key={node.node_id}
                  draggable={reorderable}
                  onDragStart={reorderable ? () => setDraggedId(node.node_id) : undefined}
                  onDragOver={reorderable ? (e) => e.preventDefault() : undefined}
                  onDrop={reorderable ? () => dropOn(node) : undefined}
                >
                  <td className="node-type">{t(`editor.type.${node.type}`)}</td>
                  <td className="node-work">{workOf.get(node.node_id) ?? ""}</td>
                  <th scope="row">
                    <button type="button" className="node-open" onClick={() => navigate(`/nodes/${node.node_id}`)}>
                      {nodeLabel(node) || t("nodes.untitled")}
                    </button>
                  </th>
                  <td className="node-version">{t("nodes.version", { version: node.version })}</td>
                  <td className="node-updated">{formatUpdated(node.updated_at, i18n.language)}</td>
                  <td>
                    <button type="button" className="node-delete" aria-label={t("editor.deleteNode")} onClick={() => remove(node)}>
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </section>
  );
}

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";

import { AssetPanel } from "./AssetPanel";
import { ExtractPanel } from "./ExtractPanel";
import { PublishPanel } from "./PublishPanel";
import { RelationshipGraph } from "./RelationshipGraph";
import { ExportPanel } from "../export/ExportPanel";
import { NodeEditor } from "./NodeEditor";
import { computeReorder } from "./reorder";
import { type StudioNode, useCreateNode, useDeleteNode, useNodes, useReorderNode } from "./useNodes";

const TREE_TYPES = ["world", "character", "story"] as const;

export function EditorPage() {
  const { t } = useTranslation();
  const { projectId = "" } = useParams();
  const { data: nodes, isPending, error } = useNodes(projectId);
  const createNode = useCreateNode(projectId);
  const deleteNode = useDeleteNode(projectId);
  const reorderNode = useReorderNode(projectId);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const byParent = useMemo(() => {
    const map = new Map<string | null, StudioNode[]>();
    for (const n of [...(nodes ?? [])].sort((a, b) => a.order - b.order)) {
      const list = map.get(n.parent_id) ?? [];
      list.push(n);
      map.set(n.parent_id, list);
    }
    return map;
  }, [nodes]);

  const handleReorder = (draggedId: string, targetId: string) => {
    const order = computeReorder(nodes ?? [], draggedId, targetId);
    if (order === null) return;
    const dragged = nodes?.find((n) => n.node_id === draggedId);
    if (dragged) reorderNode.mutate({ nodeId: draggedId, baseUpdatedAt: dragged.updated_at, order });
  };

  if (isPending) return <p>{t("common.loading")}</p>;
  if (error) return <p role="alert">{t("projects.loadError")}</p>;

  const selected = nodes?.find((n) => n.node_id === selectedId) ?? null;
  const roots = (nodes ?? [])
    .filter((n) => n.parent_id === null && n.type !== "asset")
    .sort((a, b) => a.order - b.order);

  return (
    <div className="editor-layout">
      <aside className="editor-tree">
        <div className="tree-actions">
          {TREE_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => createNode.mutate({ type, data: {} })}
            >
              {t(`editor.add.${type}`)}
            </button>
          ))}
        </div>
        <ul>
          {roots.map((node) => (
            <TreeItem
              key={node.node_id}
              node={node}
              childrenNodes={byParent.get(node.node_id) ?? []}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onReorder={handleReorder}
            />
          ))}
        </ul>
        <AssetPanel projectId={projectId} assets={(nodes ?? []).filter((n) => n.type === "asset")} />
      </aside>
      <section className="editor-main">
        {selected ? (
          <>
            <NodeEditor key={selected.node_id} projectId={projectId} node={selected} />
            {selected.type === "story" && (
              <>
                <RelationshipGraph
                  story={selected}
                  characters={(nodes ?? []).filter((n) => n.type === "character")}
                />
                <ExtractPanel projectId={projectId} storyNodeId={selected.node_id} />
                <PublishPanel projectId={projectId} storyNodeId={selected.node_id} />
                <ExportPanel projectId={projectId} storyNodeId={selected.node_id} />
              </>
            )}
            <button
              type="button"
              className="danger"
              onClick={() => {
                deleteNode.mutate(selected.node_id, { onSuccess: () => setSelectedId(null) });
              }}
            >
              {t("editor.deleteNode")}
            </button>
            {deleteNode.isError && <p role="alert">{t("editor.deleteBlocked")}</p>}
          </>
        ) : (
          <p>{t("editor.selectNode")}</p>
        )}
      </section>
    </div>
  );
}

function nodeLabel(node: StudioNode): string {
  const i18nField = (node.title_i18n ?? node.name_i18n) as Record<string, string> | undefined;
  const first = i18nField ? Object.values(i18nField).find(Boolean) : undefined;
  const staticName = (node.static as { name?: string } | undefined)?.name;
  return first || staticName || node.node_id;
}

function TreeItem({ node, childrenNodes, selectedId, onSelect, onReorder }: {
  node: StudioNode;
  childrenNodes: StudioNode[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onReorder: (draggedId: string, targetId: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <li>
      <button
        type="button"
        draggable
        onDragStart={(e) => e.dataTransfer.setData("text/node-id", node.node_id)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const draggedId = e.dataTransfer.getData("text/node-id");
          if (draggedId) onReorder(draggedId, node.node_id);
        }}
        className={node.node_id === selectedId ? "tree-node selected" : "tree-node"}
        onClick={() => onSelect(node.node_id)}
      >
        {t(`editor.type.${node.type}`)} · {nodeLabel(node)}
      </button>
      {childrenNodes.length > 0 && (
        <ul>
          {childrenNodes.map((c) => (
            <TreeItem
              key={c.node_id}
              node={c}
              childrenNodes={[]}
              selectedId={selectedId}
              onSelect={onSelect}
              onReorder={onReorder}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

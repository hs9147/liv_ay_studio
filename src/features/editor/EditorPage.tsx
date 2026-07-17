import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";

import { AssetPanel } from "./AssetPanel";
import { ExtractPanel } from "./ExtractPanel";
import { PublishPanel } from "./PublishPanel";
import { ExportPanel } from "../export/ExportPanel";
import { NodeEditor } from "./NodeEditor";
import { type StudioNode, useCreateNode, useDeleteNode, useNodes } from "./useNodes";

const TREE_TYPES = ["world", "character", "story"] as const;

export function EditorPage() {
  const { t } = useTranslation();
  const { projectId = "" } = useParams();
  const { data: nodes, isPending, error } = useNodes(projectId);
  const createNode = useCreateNode(projectId);
  const deleteNode = useDeleteNode(projectId);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const byParent = useMemo(() => {
    const map = new Map<string | null, StudioNode[]>();
    for (const n of nodes ?? []) {
      const list = map.get(n.parent_id) ?? [];
      list.push(n);
      map.set(n.parent_id, list);
    }
    return map;
  }, [nodes]);

  if (isPending) return <p>{t("common.loading")}</p>;
  if (error) return <p role="alert">{t("projects.loadError")}</p>;

  const selected = nodes?.find((n) => n.node_id === selectedId) ?? null;
  const roots = (nodes ?? []).filter((n) => n.parent_id === null && n.type !== "asset");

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

function TreeItem({ node, childrenNodes, selectedId, onSelect }: {
  node: StudioNode;
  childrenNodes: StudioNode[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <li>
      <button
        type="button"
        className={node.node_id === selectedId ? "tree-node selected" : "tree-node"}
        onClick={() => onSelect(node.node_id)}
      >
        {t(`editor.type.${node.type}`)} · {nodeLabel(node)}
      </button>
      {childrenNodes.length > 0 && (
        <ul>
          {childrenNodes.map((c) => (
            <TreeItem key={c.node_id} node={c} childrenNodes={[]} selectedId={selectedId} onSelect={onSelect} />
          ))}
        </ul>
      )}
    </li>
  );
}

// 노드 편집 — content를 JSON으로 편집(자동 저장 409). Work는 발행/번역/원본반영 액션.
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";

import { ApiError } from "../../shared/api/client";
import {
  StudioNode,
  nodeContent,
  useApplyRefUpdate,
  useDeleteNode,
  useNode,
  usePublishVn,
  useRefUpdates,
  useSaveNode,
  useTranslate,
} from "./useNodes";

function WorkActions({ node }: { node: StudioNode }) {
  const { t } = useTranslation();
  const publish = usePublishVn();
  const translate = useTranslate();
  const applyRef = useApplyRefUpdate();
  const { data: refUpdates } = useRefUpdates(node.node_id);

  return (
    <section className="panel work-actions">
      <h3>{t("editor.type.work")}</h3>

      <button type="button" disabled={publish.isPending} onClick={() => publish.mutate(node.node_id)}>
        {publish.isPending ? t("publish.running") : t("publish.run")}
      </button>
      {publish.isSuccess && (
        <p role="status">
          {t("publish.done", { publishNo: publish.data.publish_no, versionNo: publish.data.source_version_no })}
        </p>
      )}
      {publish.isError && (
        <p role="alert">
          {publish.error instanceof ApiError && publish.error.code === "STUDIO_PUBLISH_VALIDATION"
            ? t("publish.validationFailed")
            : t("publish.failed")}
        </p>
      )}

      <button
        type="button"
        disabled={translate.isPending}
        onClick={() => translate.mutate({ workNodeId: node.node_id, targets: ["en", "ja", "zh"] })}
      >
        {translate.isPending ? t("translate.running") : t("translate.run")}
      </button>
      {translate.isSuccess && (
        <p role="status">
          {t("translate.done", {
            count: Object.values(translate.data.translated).reduce((a, b) => a + b, 0),
          })}
        </p>
      )}

      <div className="ref-updates">
        <h4>{t("work.refTitle")}</h4>
        {(!refUpdates || refUpdates.length === 0) && <p>{t("work.refNone")}</p>}
        {refUpdates && refUpdates.length > 0 && (
          <ul>
            {refUpdates.map((ru) => (
              <li key={ru.node_id}>
                <code>{ru.node_id}</code>
                <button
                  type="button"
                  onClick={() => applyRef.mutate({ workNodeId: node.node_id, refNodeId: ru.node_id })}
                >
                  {t("work.refApply")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function NodeEditor() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { nodeId = "" } = useParams();
  const { data: node, isPending, error } = useNode(nodeId);
  const saveNode = useSaveNode();
  const deleteNode = useDeleteNode();

  const [draft, setDraft] = useState("");
  const [parseError, setParseError] = useState(false);

  const serverContent = useMemo(
    () => (node ? JSON.stringify(nodeContent(node), null, 2) : ""),
    [node],
  );
  useEffect(() => {
    setDraft(serverContent);
  }, [serverContent]);

  if (isPending) return <p>{t("common.loading")}</p>;
  if (error || !node) {
    return (
      <main className="centered-screen">
        <p role="alert">{t("nodes.loadError")}</p>
        <button type="button" onClick={() => navigate("/")}>{t("common.retry")}</button>
      </main>
    );
  }

  const conflict = saveNode.error instanceof ApiError && saveNode.error.code === "STUDIO_NODE_CONFLICT";

  const save = () => {
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(draft) as Record<string, unknown>;
      setParseError(false);
    } catch {
      setParseError(true);
      return;
    }
    saveNode.mutate({ nodeId: node.node_id, baseUpdatedAt: node.updated_at, data });
  };

  return (
    <main className="node-editor">
      <button type="button" onClick={() => navigate("/")}>{t("nodes.title")}</button>

      <header>
        <span className="node-type">{t(`editor.type.${node.type}`)}</span>
        <span className="node-version">{t("nodes.version", { version: node.version })}</span>
      </header>

      <label htmlFor="node-content">{t("editor.content")}</label>
      <textarea
        id="node-content"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        rows={16}
        spellCheck={false}
      />
      {parseError && <p role="alert">{t("editor.jsonError")}</p>}
      {conflict && (
        <p role="alert">
          {t("editor.conflict")}{" "}
          <button type="button" onClick={() => setDraft(serverContent)}>{t("editor.reload")}</button>
        </p>
      )}

      <div className="editor-actions">
        <button type="button" disabled={saveNode.isPending || draft === serverContent} onClick={save}>
          {saveNode.isPending ? t("editor.saving") : t("editor.saved")}
        </button>
        <button
          type="button"
          className="node-delete"
          onClick={() =>
            deleteNode.mutate(node.node_id, {
              onSuccess: () => navigate("/"),
              onError: (e) => {
                if (e instanceof ApiError && e.code === "STUDIO_NODE_REFERENCED") {
                  window.alert(t("editor.deleteBlocked"));
                }
              },
            })
          }
        >
          {t("editor.deleteNode")}
        </button>
      </div>

      {node.type === "work" && <WorkActions node={node} />}
    </main>
  );
}

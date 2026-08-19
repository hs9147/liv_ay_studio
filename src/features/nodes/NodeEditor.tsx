// 노드 편집 — 타입별 폼(스칼라 필드) + JSON 토글(복잡 필드 escape hatch). 자동 저장 409.
// Work는 발행/번역/원본반영 액션.
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";

import { ApiError, api } from "../../shared/api/client";
import { AudioPanel } from "./AudioPanel";
import { CharacterVariablesEditor, Variable } from "./CharacterVariablesEditor";
import { EvalPanel, PublishDiff } from "./EvalPanel";
import { GlossaryEditor, GlossaryTerm } from "./GlossaryEditor";
import { MultiplayerPanel } from "./MultiplayerPanel";
import { SceneBodyEditor } from "./SceneBodyEditor";
import {
  NodeType,
  StudioNode,
  nodeContent,
  nodeLabel,
  useApplyRefUpdate,
  useDeleteNode,
  useNode,
  useNodes,
  usePublishVn,
  useRefUpdates,
  useRestoreVersion,
  useSaveNode,
  useTranslate,
  useVersions,
} from "./useNodes";

type FieldType = "text" | "textarea" | "number" | "checkbox";
interface FieldDef {
  path: string;
  label: string;
  type: FieldType;
}

// 타입별 편집 가능한 스칼라 필드 (복잡 필드 variables/glossary/refs는 JSON 모드로).
const SCHEMA: Partial<Record<NodeType, FieldDef[]>> = {
  character: [
    { path: "static.name", label: "name", type: "text" },
    { path: "static.gender", label: "gender", type: "text" },
    { path: "static.personality", label: "personality", type: "textarea" },
    { path: "static.appearance", label: "appearance", type: "textarea" },
    { path: "static.intro", label: "intro", type: "textarea" },
    { path: "is_protagonist", label: "isProtagonist", type: "checkbox" },
  ],
  scene: [
    { path: "title", label: "title", type: "text" },
    { path: "summary", label: "summary", type: "textarea" },
  ],
  event: [
    { path: "name", label: "name", type: "text" },
    { path: "description", label: "description", type: "textarea" },
    { path: "priority", label: "priority", type: "number" },
  ],
  world: [
    { path: "era", label: "era", type: "text" },
    { path: "time_of_day", label: "timeOfDay", type: "text" },
    { path: "special", label: "special", type: "text" },
    { path: "description", label: "description", type: "textarea" },
    { path: "lore_text", label: "loreText", type: "textarea" },
  ],
  work: [
    { path: "kind", label: "kind", type: "text" },
    { path: "title", label: "title", type: "text" },
    { path: "synopsis", label: "synopsis", type: "textarea" },
  ],
  asset: [
    { path: "kind", label: "kind", type: "text" },
    { path: "gcs_url", label: "gcsUrl", type: "text" },
  ],
};

function getByPath(obj: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>(
    (o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined),
    obj,
  );
}

function setByPath(obj: Record<string, unknown>, path: string, value: unknown): Record<string, unknown> {
  const keys = path.split(".");
  const clone: Record<string, unknown> = { ...obj };
  let cur = clone;
  for (let i = 0; i < keys.length - 1; i += 1) {
    const next = cur[keys[i]];
    cur[keys[i]] = { ...(next && typeof next === "object" ? (next as Record<string, unknown>) : {}) };
    cur = cur[keys[i]] as Record<string, unknown>;
  }
  cur[keys[keys.length - 1]] = value;
  return clone;
}

function FormFields({
  fields,
  draft,
  onChange,
}: {
  fields: FieldDef[];
  draft: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="node-form">
      {fields.map((f) => {
        const raw = getByPath(draft, f.path);
        const label = t(`editor.field.${f.label}`);
        const set = (value: unknown) => onChange(setByPath(draft, f.path, value));
        return (
          <label key={f.path} className={`field field-${f.type}`}>
            <span>{label}</span>
            {f.type === "textarea" ? (
              <textarea value={typeof raw === "string" ? raw : ""} rows={4}
                onChange={(e) => set(e.target.value)} />
            ) : f.type === "checkbox" ? (
              <input type="checkbox" checked={raw === true} onChange={(e) => set(e.target.checked)} />
            ) : f.type === "number" ? (
              <input type="number" value={typeof raw === "number" ? raw : ""}
                onChange={(e) => set(e.target.value === "" ? undefined : Number(e.target.value))} />
            ) : (
              <input type="text" value={typeof raw === "string" ? raw : ""}
                onChange={(e) => set(e.target.value)} />
            )}
          </label>
        );
      })}
    </div>
  );
}

type TranslationLayer = Record<string, Record<string, { text?: string; summary?: string }>>;

function ExportButton({ work }: { work: StudioNode }) {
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

// 에셋 노드 참조 선택 (character base/closeup · world background — 발행 시 URL 치환 대상)
function AssetRefField({
  label,
  value,
  assets,
  kind,
  onChange,
}: {
  label: string;
  value: string;
  assets: StudioNode[];
  kind: string;
  onChange: (nodeId: string) => void;
}) {
  const { t } = useTranslation();
  const options = assets.filter((a) => a.kind === kind);
  return (
    <label className="field field-asset">
      <span>{t(`editor.field.${label}`)}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t("editor.field.noAsset")}</option>
        {options.map((a) => (
          <option key={a.node_id} value={a.node_id}>
            {`${t(`assets.kind.${String(a.kind)}`)} · ${a.node_id.slice(-6)}`}
          </option>
        ))}
      </select>
    </label>
  );
}

function WorkActions({ node }: { node: StudioNode }) {
  const { t } = useTranslation();
  // 인물별 BGM은 이 Work가 참조하는 인물에만 물어본다.
  const { data: characters } = useNodes("character");
  const publish = usePublishVn();
  const translate = useTranslate();
  const applyRef = useApplyRefUpdate();
  const { data: refUpdates } = useRefUpdates(node.node_id);

  return (
    <section className="panel work-actions">
      <h3>{t("editor.type.work")}</h3>

      <Link className="preview-link" to={`/preview/${node.node_id}`}>{t("preview.play")}</Link>

      {/* 재발행은 나가 있는 작품을 덮는다 — 무엇이 바뀌는지 누르기 전에 본다. */}
      <PublishDiff node={node} />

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

      <ExportButton work={node} />

      <AudioPanel node={node} characters={characters ?? []} />

      <MultiplayerPanel node={node} />

      <EvalPanel node={node} />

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

function VersionPanel({ node }: { node: StudioNode }) {
  const { t } = useTranslation();
  const { data: versions } = useVersions(node.node_id);
  const restore = useRestoreVersion();

  // 복원은 편집 중인 초안을 덮는다. 서버가 직전 상태를 한 판 얼려 주므로 되돌릴 수는
  // 있지만, 되돌릴 수 있다는 것과 물어보지 않아도 된다는 것은 다르다.
  const confirmRestore = (versionNo: number) => {
    if (!window.confirm(t("versions.confirm", { versionNo }))) return;
    restore.mutate({ nodeId: node.node_id, versionNo });
  };

  return (
    <section className="panel versions">
      <h3>{t("versions.title")}</h3>
      {(!versions || versions.length === 0) && <p>{t("versions.none")}</p>}
      {versions && versions.length > 0 && (
        <ul>
          {versions.map((v) => (
            <li key={v.version_no}>
              <strong>{t("versions.label", { versionNo: v.version_no })}</strong>{" "}
              <small>{v.event ?? "-"}</small>{" "}
              <small>{v.created_at ? new Date(v.created_at).toLocaleString() : ""}</small>{" "}
              <button
                type="button"
                disabled={restore.isPending}
                onClick={() => confirmRestore(v.version_no)}
              >
                {t("versions.restore")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {restore.isSuccess && <p role="status">{t("versions.restored")}</p>}
      {restore.isError && <p role="alert">{t("versions.restoreFailed")}</p>}
    </section>
  );
}

export function NodeEditor() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { nodeId = "" } = useParams();
  const { data: node, isPending, error } = useNode(nodeId);
  const { data: allCharacters } = useNodes("character");
  const { data: allAssets } = useNodes("asset");
  const saveNode = useSaveNode();
  const deleteNode = useDeleteNode();

  const [mode, setMode] = useState<"form" | "json">("form");
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [json, setJson] = useState("");
  const [parseError, setParseError] = useState(false);

  const serverContent = useMemo(() => (node ? nodeContent(node) : {}), [node]);
  useEffect(() => {
    setDraft(serverContent);
    setJson(JSON.stringify(serverContent, null, 2));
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

  const fields = SCHEMA[node.type] ?? [];
  const conflict = saveNode.error instanceof ApiError && saveNode.error.code === "STUDIO_NODE_CONFLICT";
  const serverJson = JSON.stringify(serverContent, null, 2);
  const dirty = mode === "form" ? JSON.stringify(draft) !== JSON.stringify(serverContent) : json !== serverJson;

  const save = () => {
    let data: Record<string, unknown>;
    if (mode === "form") {
      data = draft;
    } else {
      try {
        data = JSON.parse(json) as Record<string, unknown>;
        setParseError(false);
      } catch {
        setParseError(true);
        return;
      }
    }
    saveNode.mutate({ nodeId: node.node_id, baseUpdatedAt: node.updated_at, data });
  };

  const switchMode = (next: "form" | "json") => {
    if (next === "json") setJson(JSON.stringify(draft, null, 2));
    else {
      try {
        setDraft(JSON.parse(json) as Record<string, unknown>);
      } catch {
        /* JSON이 깨졌으면 폼 전환 시 draft 유지 */
      }
    }
    setMode(next);
  };

  return (
    <main className="node-editor">
      <button type="button" onClick={() => navigate("/")}>{t("nodes.title")}</button>

      <header>
        <span className="node-type">{t(`editor.type.${node.type}`)}</span>
        <span className="node-version">{t("nodes.version", { version: node.version })}</span>
        <span className="mode-toggle">
          <button type="button" aria-pressed={mode === "form"} onClick={() => switchMode("form")}
            disabled={fields.length === 0}>
            {t("editor.mode.form")}
          </button>
          <button type="button" aria-pressed={mode === "json"} onClick={() => switchMode("json")}>
            {t("editor.mode.json")}
          </button>
        </span>
      </header>

      {mode === "form" && fields.length > 0 ? (
        <>
          <FormFields fields={fields} draft={draft} onChange={setDraft} />
          {node.type === "character" && (
            <>
              <AssetRefField
                label="baseImage"
                kind="character_base"
                assets={allAssets ?? []}
                value={typeof getByPath(draft, "static.base_image") === "string"
                  ? (getByPath(draft, "static.base_image") as string) : ""}
                onChange={(id) => setDraft(setByPath(draft, "static.base_image", id || undefined))}
              />
              <AssetRefField
                label="closeupImage"
                kind="character_closeup"
                assets={allAssets ?? []}
                value={typeof getByPath(draft, "static.closeup_image") === "string"
                  ? (getByPath(draft, "static.closeup_image") as string) : ""}
                onChange={(id) => setDraft(setByPath(draft, "static.closeup_image", id || undefined))}
              />
            </>
          )}
          {node.type === "world" && (
            <AssetRefField
              label="backgroundImage"
              kind="background"
              assets={allAssets ?? []}
              value={typeof draft.background_image === "string" ? draft.background_image : ""}
              onChange={(id) => setDraft(setByPath(draft, "background_image", id || undefined))}
            />
          )}
          {node.type === "character" && (
            <CharacterVariablesEditor
              value={(draft.variables as Variable[] | undefined) ?? []}
              characters={(allCharacters ?? [])
                .filter((c) => c.node_id !== node.node_id)
                .map((c) => ({ node_id: c.node_id, name: nodeLabel(c) }))}
              onChange={(v) => setDraft(setByPath(draft, "variables", v))}
            />
          )}
          {node.type === "scene" && (
            <SceneBodyEditor
              key={node.node_id}
              value={typeof draft.text === "string" ? draft.text : ""}
              onChange={(text) => setDraft(setByPath(draft, "text", text))}
            />
          )}
          {node.type === "world" && (
            <GlossaryEditor
              value={(draft.glossary as GlossaryTerm[] | undefined) ?? []}
              onChange={(v) => setDraft(setByPath(draft, "glossary", v))}
            />
          )}
        </>
      ) : (
        <>
          <label htmlFor="node-content">{t("editor.content")}</label>
          <textarea id="node-content" value={json} onChange={(e) => setJson(e.target.value)}
            rows={16} spellCheck={false} />
          {parseError && <p role="alert">{t("editor.jsonError")}</p>}
        </>
      )}

      {conflict && (
        <p role="alert">
          {t("editor.conflict")}{" "}
          <button type="button" onClick={() => { setDraft(serverContent); setJson(serverJson); }}>
            {t("editor.reload")}
          </button>
        </p>
      )}

      <div className="editor-actions">
        <button type="button" disabled={saveNode.isPending || !dirty} onClick={save}>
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

      <VersionPanel node={node} />

      {node.type === "work" && <WorkActions node={node} />}
    </main>
  );
}

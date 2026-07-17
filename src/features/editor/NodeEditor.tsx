// 노드 편집 폼 + 자동 저장 (디바운스 2s, base_updated_at 조건부 — 409 시 충돌 배너)
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";

import { ApiError } from "../../shared/api/client";
import { type StudioNode, useSaveNode } from "./useNodes";

// 타입별 편집 필드: [필드명, i18n 여부, 장문(TipTap) 여부]
const FIELDS: Record<string, [string, boolean, boolean][]> = {
  world: [["name_i18n", true, false], ["era_i18n", true, false], ["description_i18n", true, false], ["lore_text_i18n", true, true]],
  story: [["title_i18n", true, false], ["synopsis_i18n", true, false], ["genre_i18n", true, false]],
  scene: [["title_i18n", true, false], ["summary_i18n", true, false], ["text_i18n", true, true]],
  event: [["name_i18n", true, false], ["description_i18n", true, false]],
  character: [],
  asset: [],
};

const PRIMARY = "ko"; // I3: 원문 locale 우선 편집 — 타 locale은 번역 파이프라인(후속)

export function NodeEditor({ projectId, node }: { projectId: string; node: StudioNode }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const save = useSaveNode(projectId);
  const [conflict, setConflict] = useState(false);
  const baseRef = useRef(node.updated_at);
  const draftRef = useRef<Record<string, unknown>>({});
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const flush = () => {
    const data = draftRef.current;
    if (Object.keys(data).length === 0) return;
    draftRef.current = {};
    save.mutate(
      { nodeId: node.node_id, baseUpdatedAt: baseRef.current, data },
      {
        onSuccess: (saved) => {
          baseRef.current = saved.updated_at;
        },
        onError: (e) => {
          if (e instanceof ApiError && e.code === "STUDIO_NODE_CONFLICT") setConflict(true);
        },
      },
    );
  };

  const queue = (field: string, value: unknown) => {
    draftRef.current[field] = value;
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flush, 2000);
  };

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const character = node.type === "character";
  const staticData = (node.static ?? {}) as Record<string, unknown>;

  return (
    <div className="node-editor">
      {conflict && (
        <div role="alert" className="conflict-banner">
          {t("editor.conflict")}
          <button
            type="button"
            onClick={() => {
              setConflict(false);
              qc.invalidateQueries({ queryKey: ["projects", projectId, "nodes"] });
            }}
          >
            {t("editor.reload")}
          </button>
        </div>
      )}
      {(FIELDS[node.type] ?? []).map(([field, isI18n, long]) => {
        const current = isI18n
          ? ((node[field] as Record<string, string> | undefined)?.[PRIMARY] ?? "")
          : String(node[field] ?? "");
        const onChange = (value: string) =>
          queue(field, isI18n ? { ...(node[field] as object ?? {}), [PRIMARY]: value } : value);
        return long ? (
          <LongText key={field} label={t(`editor.field.${field}`)} initial={current} onChange={onChange} />
        ) : (
          <label key={field} className="field">
            <span>{t(`editor.field.${field}`)}</span>
            <input defaultValue={current} onChange={(e) => onChange(e.target.value)} />
          </label>
        );
      })}
      {character && (
        <>
          <label className="field">
            <span>{t("editor.field.characterName")}</span>
            <input
              defaultValue={String(staticData.name ?? "")}
              onChange={(e) => queue("static", { ...staticData, name: e.target.value })}
            />
          </label>
          <LongText
            label={t("editor.field.personality")}
            initial={String(staticData.personality ?? "")}
            onChange={(v) => queue("static", { ...staticData, personality: v })}
          />
        </>
      )}
      <p className="save-status">
        {save.isPending ? t("editor.saving") : t("editor.saved")}
      </p>
    </div>
  );
}

function LongText({ label, initial, onChange }: {
  label: string;
  initial: string;
  onChange: (v: string) => void;
}) {
  const editor = useEditor({
    extensions: [StarterKit],
    content: initial,
    onUpdate: ({ editor }) => onChange(editor.getText()),
  });
  return (
    <div className="field">
      <span>{label}</span>
      <EditorContent editor={editor} className="tiptap" />
    </div>
  );
}

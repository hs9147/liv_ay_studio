// 설정문 붙여넣기 → 구조 생성 (기존 추출 서비스 중계 — 긴 AI 호출)
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useExtract } from "./useNodes";

export function ExtractPanel({ projectId, storyNodeId }: { projectId: string; storyNodeId: string }) {
  const { t } = useTranslation();
  const extract = useExtract(projectId);
  const [context, setContext] = useState("");

  return (
    <details className="panel">
      <summary>{t("editor.extract.title")}</summary>
      <p>{t("editor.extract.description")}</p>
      <textarea
        rows={8}
        value={context}
        onChange={(e) => setContext(e.target.value)}
        placeholder={t("editor.extract.placeholder")}
      />
      <button
        type="button"
        disabled={context.length < 100 || extract.isPending}
        onClick={() => extract.mutate({ storyNodeId, context })}
      >
        {extract.isPending ? t("editor.extract.running") : t("editor.extract.run")}
      </button>
      {extract.isError && <p role="alert">{t("editor.extract.failed")}</p>}
      {extract.isSuccess && <p>{t("editor.extract.done")}</p>}
    </details>
  );
}

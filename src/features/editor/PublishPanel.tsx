// VN 퍼블리시 (M5) — 발행 후 평가·등록·공개는 기존 앱 절차를 따른다
import { useTranslation } from "react-i18next";

import { ApiError, api } from "../../shared/api/client";
import { usePublishVn } from "./useNodes";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export function PublishPanel({ projectId, storyNodeId }: { projectId: string; storyNodeId: string }) {
  const { t } = useTranslation();
  const publish = usePublishVn(projectId);
  const qc = useQueryClient();
  const translate = useMutation({
    mutationFn: () =>
      api<{ translated: Record<string, number> }>(
        `/api/v1/studio/projects/${projectId}/stories/${storyNodeId}/translate`,
        { method: "POST", body: JSON.stringify({}) },
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["projects", projectId, "nodes"] }),
  });

  const errorKey =
    publish.error instanceof ApiError && publish.error.code === "STUDIO_PUBLISH_VALIDATION"
      ? "publish.validationFailed"
      : "publish.failed";

  return (
    <details className="panel">
      <summary>{t("publish.title")}</summary>
      <p>{t("publish.description")}</p>
      <button type="button" disabled={translate.isPending} onClick={() => translate.mutate()}>
        {translate.isPending ? t("translate.running") : t("translate.run")}
      </button>
      {translate.isSuccess && (
        <p>{t("translate.done", { count: Object.values(translate.data.translated).reduce((a, b) => a + b, 0) })}</p>
      )}
      {translate.isError && <p role="alert">{t("translate.failed")}</p>}
      <button
        type="button"
        disabled={publish.isPending}
        onClick={() => publish.mutate(storyNodeId)}
      >
        {publish.isPending ? t("publish.running") : t("publish.run")}
      </button>
      {publish.isError && <p role="alert">{t(errorKey)}</p>}
      {publish.isSuccess && (
        <p>
          {t("publish.done", {
            publishNo: publish.data.publish_no,
            versionNo: publish.data.source_version_no,
          })}
        </p>
      )}
    </details>
  );
}

// 재구독 복원 (A-2 ② "재구독 시 복원 제공").
//
// 목록이 비었을 때만 나온다. 이관은 만료 +1개월에 돌고, 그 뒤 다시 들어온 작가에게는
// **작업물이 통째로 사라진 것처럼 보인다** — 어디로 갔는지 말해 주지 않으면 그게 전부다.
// 서버도 노드가 하나라도 있으면 복원을 거절하므로(덮어쓰기라서), 나오는 자리와 되는
// 자리가 같다.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { api } from "../../shared/api/client";

interface ArchiveState {
  exists: boolean;
  archived_at?: string;
  nodes?: number;
}

export function RestorePanel() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();

  const { data } = useQuery({
    queryKey: ["studio-archive"],
    queryFn: () => api<ArchiveState>("/api/v1/studio/archive"),
    retry: false,
  });

  const restore = useMutation({
    mutationFn: () => api<{ nodes: number }>("/api/v1/studio/archive/restore", { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["nodes"] });
      qc.invalidateQueries({ queryKey: ["studio-archive"] });
    },
  });

  if (!data?.exists) return null;

  const archivedAt = data.archived_at ? new Date(data.archived_at) : null;
  const when =
    archivedAt && !Number.isNaN(archivedAt.getTime())
      ? archivedAt.toLocaleDateString(i18n.language)
      : "";

  return (
    <p className="restore-archive">
      {t("archive.found", { count: data.nodes ?? 0, when })}{" "}
      <button type="button" disabled={restore.isPending} onClick={() => restore.mutate()}>
        {restore.isPending ? t("archive.restoring") : t("archive.restore")}
      </button>
      {restore.isError && <span role="alert">{t("archive.restoreFailed")}</span>}
    </p>
  );
}

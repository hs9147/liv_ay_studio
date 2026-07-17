// 클라이언트 전자책 익스포트 (C1 — 로컬 다운로드, 서버 업로드 없음, 무과금 C10).
// locale 4종 순차 빌드 (I3 — 메모리 피크 방지), Web Worker 실행 (C8).
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { SUPPORTED_LOCALES } from "../../i18n";
import { api } from "../../shared/api/client";

interface Snapshot {
  project: Record<string, unknown>;
  nodes: { node_id: string; type: string; [key: string]: unknown }[];
  version_no: number;
}

type Phase = { state: "idle" } | { state: "running"; locale: string; pct: number } | { state: "done" } | { state: "error" };

export function ExportPanel({ projectId, storyNodeId }: { projectId: string; storyNodeId: string }) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>({ state: "idle" });
  const runningRef = useRef(false);

  const buildLocale = (snapshot: Snapshot, locale: string) =>
    new Promise<void>((resolve, reject) => {
      const worker = new Worker(new URL("../../workers/epub.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = (e) => {
        const msg = e.data;
        if (msg.type === "progress") {
          setPhase({ state: "running", locale, pct: msg.pct });
        } else if (msg.type === "done") {
          const url = URL.createObjectURL(msg.blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = msg.filename;
          a.click();
          URL.revokeObjectURL(url);
          worker.terminate();
          resolve();
        } else {
          worker.terminate();
          reject(new Error(msg.code));
        }
      };
      worker.postMessage({ snapshot, locale, versionNo: snapshot.version_no, storyNodeId });
    });

  const run = async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setPhase({ state: "running", locale: SUPPORTED_LOCALES[0], pct: 0 });
    try {
      const snapshot = await api<Snapshot>(`/api/v1/studio/projects/${projectId}/export-snapshot`);
      for (const locale of SUPPORTED_LOCALES) {
        setPhase({ state: "running", locale, pct: 0 });
        await buildLocale(snapshot, locale);
      }
      setPhase({ state: "done" });
    } catch {
      setPhase({ state: "error" });
    } finally {
      runningRef.current = false;
    }
  };

  return (
    <details className="panel">
      <summary>{t("export.title")}</summary>
      <p>{t("export.description")}</p>
      <button type="button" disabled={phase.state === "running"} onClick={run}>
        {t("export.run")}
      </button>
      {phase.state === "running" && (
        <p>
          {t("export.progress", { locale: phase.locale, pct: phase.pct })}
        </p>
      )}
      {phase.state === "done" && <p>{t("export.done")}</p>}
      {phase.state === "error" && <p role="alert">{t("export.failed")}</p>}
      <p>
        {SUPPORTED_LOCALES.map((locale) => (
          <button
            key={locale}
            type="button"
            onClick={() =>
              window.open(`/projects/${projectId}/print/${storyNodeId}?locale=${locale}`, "_blank")
            }
          >
            {t("export.pdf", { locale })}
          </button>
        ))}
      </p>
    </details>
  );
}

// Asset Library — AI 이미지 생성 (보석 차감은 서버 통제 — NFR-1)
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ApiError } from "../../shared/api/client";
import { type StudioNode, useGenerateAsset } from "./useNodes";

const KINDS = ["character_base", "character_closeup", "background", "illustration", "thumbnail"];

export function AssetPanel({ projectId, assets }: { projectId: string; assets: StudioNode[] }) {
  const { t } = useTranslation();
  const generate = useGenerateAsset(projectId);
  const [prompt, setPrompt] = useState("");
  const [kind, setKind] = useState(KINDS[0]);

  const errorKey =
    generate.error instanceof ApiError && generate.error.code === "INSUFFICIENT_GEM"
      ? "assets.insufficientGem"
      : "assets.failed";

  return (
    <details className="panel">
      <summary>{t("assets.title", { count: assets.length })}</summary>
      <select aria-label="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
        {KINDS.map((k) => (
          <option key={k} value={k}>
            {t(`assets.kind.${k}`)}
          </option>
        ))}
      </select>
      <textarea
        rows={3}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder={t("assets.promptPlaceholder")}
      />
      <button
        type="button"
        disabled={!prompt.trim() || generate.isPending}
        onClick={() => generate.mutate({ kind, prompt })}
      >
        {generate.isPending ? t("assets.generating") : t("assets.generate")}
      </button>
      {generate.isError && <p role="alert">{t(errorKey)}</p>}
      <ul className="asset-grid">
        {assets.map((a) => (
          <li key={a.node_id}>
            <img src={String(a.gcs_url ?? "")} alt={String(a.kind ?? "asset")} loading="lazy" />
          </li>
        ))}
      </ul>
    </details>
  );
}

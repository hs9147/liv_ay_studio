// 에셋 생성 UI — AI 이미지(보석 과금) 생성 + 생성된 asset 노드 갤러리.
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ApiError } from "../../shared/api/client";
import { useGenerateAsset, useNodes } from "./useNodes";

const KINDS = ["character_base", "character_closeup", "background", "illustration", "thumbnail"];

export function AssetPanel() {
  const { t } = useTranslation();
  const generate = useGenerateAsset();
  const { data: assets } = useNodes("asset");
  const [kind, setKind] = useState(KINDS[0]);
  const [prompt, setPrompt] = useState("");

  const insufficient =
    generate.error instanceof ApiError && generate.error.code.includes("GEM");

  return (
    <section className="panel asset-panel">
      <h3>{t("assets.title", { count: assets?.length ?? 0 })}</h3>

      <select value={kind} onChange={(e) => setKind(e.target.value)}>
        {KINDS.map((k) => (
          <option key={k} value={k}>
            {t(`assets.kind.${k}`)}
          </option>
        ))}
      </select>
      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder={t("assets.promptPlaceholder")}
        rows={2}
      />
      <button
        type="button"
        disabled={generate.isPending || prompt.trim().length === 0}
        onClick={() => generate.mutate({ kind, prompt })}
      >
        {generate.isPending ? t("assets.generating") : t("assets.generate")}
      </button>
      {generate.isError && (
        <p role="alert">{insufficient ? t("assets.insufficientGem") : t("assets.failed")}</p>
      )}

      {assets && assets.length > 0 && (
        <ul className="asset-gallery">
          {assets.map((a) => (
            <li key={a.node_id}>
              {typeof a.gcs_url === "string" && a.gcs_url ? (
                <img src={a.gcs_url} alt={String(a.kind ?? "")} loading="lazy" />
              ) : null}
              <span>{t(`assets.kind.${String(a.kind)}`)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

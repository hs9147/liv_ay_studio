import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { GameDefinition } from "../../contract/engine/index";
import { mountUnityDraft } from "./unityHost";

function RuntimeCanvas({ def }: { def: GameDefinition }) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState("loading");
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!canvas.current) return;
    return mountUnityDraft(canvas.current, def, (next, reason) => {
      setState(next); setMessage(reason ?? "");
    });
  }, [def]);
  return <>
    <p role={state === "error" ? "alert" : "status"}>
      {t(`unity.${state}`)}{message && ` · ${t(`unity.reason.${message}`, { defaultValue: message })}`}
    </p>
    <canvas ref={canvas} width={960} height={600} aria-label={t("unity.canvas")} style={{ width: "100%", maxWidth: 960 }} />
  </>;
}

export function UnityPreviewPanel({ def }: { def: GameDefinition }) {
  const { t } = useTranslation();
  const [active, setActive] = useState(false);
  return <section className="panel">
    <h3>{t("unity.title")}</h3><p>{t("unity.notice")}</p>
    <button type="button" onClick={() => setActive((v) => !v)}>{t(active ? "unity.stop" : "unity.start")}</button>
    {active && <RuntimeCanvas def={def} />}
  </section>;
}

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, ApiError } from "../../shared/api/client";

interface Scene {
  situation?: string;
  outcome_description?: string;
  background_image_url?: string;
  dialogue?: { character_id: string; speech?: string; action?: string }[];
  characters_on_scene?: { character_id: string; image_url?: string; current_state?: Record<string, unknown> }[];
  choices?: { id: number; text: string; is_custom?: boolean }[];
  coin_balance?: number;
  coin_costs?: Record<string, number>;
}
interface Started { session_id: string; first_scene: Scene }

export function VnPlaytestPanel({ workId }: { workId: string }) {
  const { t } = useTranslation();
  const [scene, setScene] = useState<Scene | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const session = useRef<string | null>(null);
  const mounted = useRef(true);
  const inFlight = useRef(false);
  const close = (id: string) => api(`/api/v1/studio/vn-preview/sessions/${id}`, { method: "DELETE" });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (session.current && !inFlight.current) {
        void close(session.current).catch(() => undefined);
        session.current = null;
      }
    };
  }, []);

  const run = async (choice?: { choice_id?: number; custom_text?: string }) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setError(null);
    try {
      if (!session.current) {
        const result = await api<Started>(`/api/v1/studio/vn-preview/works/${workId}/start`, { method: "POST" });
        if (!mounted.current) { await close(result.session_id); return; }
        session.current = result.session_id;
        setScene(result.first_scene);
      } else {
        const result = await api<Scene>(`/api/v1/studio/vn-preview/sessions/${session.current}/next`, {
          method: "POST", body: JSON.stringify(choice ?? {}),
        });
        if (mounted.current) { setScene(result); setCustom(""); }
      }
    } catch (e) {
      if (mounted.current) setError(e instanceof ApiError ? e.code : "HTTP_ERROR");
    } finally {
      inFlight.current = false;
      if (!mounted.current && session.current) {
        void close(session.current).catch(() => undefined);
        session.current = null;
      }
      if (mounted.current) setBusy(false);
    }
  };
  const stop = async () => {
    const id = session.current;
    if (!id || inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setError(null);
    try {
      await close(id);
      session.current = null;
      if (mounted.current) setScene(null);
    } catch (e) {
      if (mounted.current) setError(e instanceof ApiError ? e.code : "HTTP_ERROR");
    } finally { inFlight.current = false; if (mounted.current) setBusy(false); }
  };

  return (
    <section className="panel vn-playtest">
      <h3>{t("playtest.title")}</h3>
      <p>{t("playtest.costNotice")}</p>
      {!scene && <button type="button" disabled={busy} onClick={() => void run()}>{t("playtest.start")}</button>}
      {busy && <p role="status">{t("playtest.running")}</p>}
      {error && <p role="alert">{t("playtest.failed", { code: error })}</p>}
      {scene && <>
        {scene.background_image_url && <img src={scene.background_image_url} alt={t("preview.backgroundLabel")} />}
        <p>{scene.outcome_description}</p><p>{scene.situation}</p>
        {scene.characters_on_scene?.map((c) => <div key={c.character_id}>
          {c.image_url && <img src={c.image_url} alt={c.character_id} />}
          <details><summary>{c.character_id}</summary><pre>{JSON.stringify(c.current_state, null, 2)}</pre></details>
        </div>)}
        {scene.dialogue?.map((line, i) => <p key={i}><strong>{line.character_id}</strong>{" "}{line.speech}{" "}{line.action}</p>)}
        {scene.coin_balance != null && <p>{t("playtest.balance", { count: scene.coin_balance })}</p>}
        {scene.coin_costs && <dl>{Object.entries(scene.coin_costs).map(([kind, cost]) =>
          <div key={kind}><dt>{t(`playtest.cost.${kind}`, { defaultValue: kind })}</dt><dd>{cost}</dd></div>)}</dl>}
        {scene.choices?.filter((c) => !c.is_custom).map((c) => <button key={c.id} type="button" disabled={busy}
          onClick={() => void run({ choice_id: c.id })}>{c.text}</button>)}
        <form onSubmit={(e) => { e.preventDefault(); if (custom.trim()) void run({ custom_text: custom.trim() }); }}>
          <label>{t("playtest.custom")}<input maxLength={200} value={custom} onChange={(e) => setCustom(e.target.value)} disabled={busy} /></label>
          <button type="submit" disabled={busy || !custom.trim()}>{t("playtest.send")}</button>
        </form>
        <button type="button" disabled={busy} onClick={() => void run({})}>{t("playtest.reload")}</button>
        <button type="button" disabled={busy} onClick={() => void stop()}>{t("playtest.stop")}</button>
      </>}
    </section>
  );
}

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, ApiError } from "../../shared/api/client";

// 미리보기는 앱과 같은 플레이 엔진의 결과를 그대로 돌려준다(start·next 같은 모양).
interface Scene {
  narration?: string;
  dialogue?: { speaker: string; text: string; emotion?: string }[];
  choices?: string[];
}
interface PlayResult {
  session_id: string;
  scene: Scene;
  present?: { character_id: string; name: string; image_url?: string | null; [state: string]: unknown }[];
  facts?: string[];
}

export function VnPlaytestPanel({ workId }: { workId: string }) {
  const { t } = useTranslation();
  const [scene, setScene] = useState<PlayResult | null>(null);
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
        const result = await api<PlayResult>(`/api/v1/studio/vn-preview/works/${workId}/start`, { method: "POST" });
        if (!mounted.current) { await close(result.session_id); return; }
        session.current = result.session_id;
        setScene(result);
      } else {
        const result = await api<PlayResult>(`/api/v1/studio/vn-preview/sessions/${session.current}/next`, {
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
        <p>{scene.scene.narration}</p>
        {scene.present?.map(({ character_id, name, image_url, ...state }) => <div key={character_id}>
          {image_url && <img src={image_url} alt={name} />}
          <details><summary>{name}</summary><pre>{JSON.stringify(state, null, 2)}</pre></details>
        </div>)}
        {scene.scene.dialogue?.map((line, i) => <p key={i}><strong>{line.speaker}</strong>{" "}{line.text}</p>)}
        {scene.scene.choices?.map((text, i) => <button key={i} type="button" disabled={busy}
          onClick={() => void run({ choice_id: i })}>{text}</button>)}
        <form onSubmit={(e) => { e.preventDefault(); if (custom.trim()) void run({ custom_text: custom.trim() }); }}>
          <label>{t("playtest.custom")}<input maxLength={200} value={custom} onChange={(e) => setCustom(e.target.value)} disabled={busy} /></label>
          <button type="submit" disabled={busy || !custom.trim()}>{t("playtest.send")}</button>
        </form>
        <button type="button" disabled={busy} onClick={() => void stop()}>{t("playtest.stop")}</button>
      </>}
    </section>
  );
}

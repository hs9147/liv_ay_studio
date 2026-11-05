import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { ApiError } from "../../shared/api/client";
import { model3dApi, type Model3DJob } from "./api";
import { renderAndUpload } from "./pipeline";
import { RENDER_NAMES, VIEWS, type View, type RenderName } from "./profile";

export function Model3DScreen() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [jobId, setJobId] = useState(params.get("job") ?? "");
  const [contentId, setContentId] = useState("");
  const [characterId, setCharacterId] = useState("");
  const [seed, setSeed] = useState(0);
  const [paidConfirmed, setPaidConfirmed] = useState(false);
  const [job, setJob] = useState<Model3DJob>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const [previews, setPreviews] = useState<Partial<Record<RenderName, string>>>({});
  const [front, setFront] = useState<View>("front");
  const [applied, setApplied] = useState(false);
  const active = useRef<AbortController | null>(null);
  const urls = useRef<string[]>([]);

  useEffect(() => () => {
    active.current?.abort();
    urls.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function received(next: Model3DJob): void {
    setJob(next); setJobId(next.job_id);
    setParams({ job: next.job_id }, { replace: true });
    setApplied(false);
  }

  async function run(operation: (signal: AbortSignal) => Promise<void>): Promise<void> {
    // ref를 먼저 잠가 같은 프레임의 중복 클릭도 막는다.
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true); setError(""); setProgress(0);
    try {
      await operation(controller.signal);
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(reason instanceof ApiError ? reason.code : reason instanceof Error ? reason.message : "HTTP_ERROR");
      }
    } finally {
      if (active.current === controller) {
        active.current = null; setBusy(false);
      }
    }
  }

  function clearPreviews(): void {
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current = []; setPreviews({});
  }

  // URL은 재접속용 작업 ID만 보관한다. 조회 버튼은 GET이며 유료 생성을 하지 않는다.
  function load(): void {
    void run(async (signal) => {
      const next = await model3dApi.get(jobId.trim(), signal);
      signal.throwIfAborted(); clearPreviews(); received(next);
    });
  }

  return <section className="panel model3d-screen">
    <h2>{t("model3d.title")}</h2>
    <p>{t("model3d.description")}</p>
    {!import.meta.env.VITE_MEDIA_API_URL && <p role="alert">{t("model3d.notConfigured")}</p>}
    <fieldset disabled={busy}>
      <legend>{t("model3d.open")}</legend>
      <label>{t("model3d.jobId")} <input value={jobId} onChange={(e) => setJobId(e.target.value)} /></label>
      <button type="button" disabled={!/^[a-f0-9]{64}$/.test(jobId.trim())} onClick={load}>{t("model3d.load")}</button>
    </fieldset>
    <details>
      <summary>{t("model3d.createTitle")}</summary>
      <p>{t("model3d.paidNotice")}</p>
      <fieldset disabled={busy}>
        <label>{t("model3d.contentId")} <input value={contentId} onChange={(e) => setContentId(e.target.value)} /></label>
        <label>{t("model3d.characterId")} <input value={characterId} onChange={(e) => setCharacterId(e.target.value)} /></label>
        <label>{t("model3d.seed")} <input type="number" min={0} max={2147483647} value={seed}
          onChange={(e) => setSeed(Number(e.target.value))} /></label>
        <label><input type="checkbox" checked={paidConfirmed} onChange={(e) => setPaidConfirmed(e.target.checked)} />{t("model3d.paidConfirm")}</label>
        <button type="button" disabled={!paidConfirmed || !contentId.trim() || !characterId.trim() ||
          !Number.isInteger(seed) || seed < 0 || seed > 2147483647}
          onClick={() => void run(async (signal) => {
            const next = await model3dApi.create(contentId.trim(), characterId.trim(), seed, signal);
            signal.throwIfAborted(); clearPreviews(); received(next);
          })}>{t("model3d.create")}</button>
      </fieldset>
    </details>
    {job && <>
      <p>{job.content_id} / {job.character_id}</p>
      <p role="status">{t(`model3d.status.${job.status}`, { defaultValue: job.status })}</p>
      {job.error_code && <p role="alert">{t(`model3d.errors.${job.error_code}`, { defaultValue: job.error_code })}</p>}
      {!job.source_current && <p role="alert">{t("model3d.stale")}</p>}
      {job.renderer === "client" && ["pending", "generating", "rendering"].includes(job.status) &&
        <button type="button" disabled={busy || !job.source_current} onClick={() => void run(async (signal) => {
          const next = await model3dApi.advance(job.job_id, signal);
          signal.throwIfAborted(); received(next);
        })}>{t("model3d.advance")}</button>}
      <p>{t("model3d.foregroundNotice")}</p>
      <button type="button" disabled={busy || !job.source_current || job.status !== "awaiting_client_render"}
        onClick={() => void run(async (signal) => {
          const next = await renderAndUpload(job, { signal,
            onProgress: (_name, count) => setProgress(count),
            onPreview: (views) => {
              clearPreviews();
              const next = Object.fromEntries(RENDER_NAMES.map((name) => [name, URL.createObjectURL(views[name])]));
              urls.current = Object.values(next); setPreviews(next);
            },
          });
          signal.throwIfAborted(); received(next);
        })}>{t("model3d.render")}</button>
      {busy && <><p role="status">{t("model3d.progress", { count: progress })}</p>
        <button type="button" onClick={() => active.current?.abort()}>{t("model3d.cancel")}</button></>}
      <div className="model3d-previews">
        {RENDER_NAMES.map((name) => {
          const url = job.status === "ready" ? job.renders?.[name] : previews[name];
          return url ? <figure key={name}>
            <img src={url} alt={t(`model3d.views.${name}`)} width={170} height={255} />
            <figcaption>{t(`model3d.views.${name}`)}</figcaption>
          </figure> : null;
        })}
      </div>
      {job.status === "ready" && <fieldset disabled={busy || !job.source_current}>
        <legend>{t("model3d.review")}</legend>
        <p>{t("model3d.reviewNotice")}</p>
        {VIEWS.map((view) => <label key={view}><input type="radio" name="front-view" checked={front === view}
          onChange={() => setFront(view)} />{t(`model3d.views.${view}`)}</label>)}
        <button type="button" onClick={() => void run(async () => {
          await model3dApi.apply(job.job_id, front); setApplied(true);
        })}>{t("model3d.apply")}</button>
        {applied && <p role="status">{t("model3d.applied")}</p>}
      </fieldset>}
    </>}
    {error && <p role="alert">{t(`model3d.errors.${error}`, { defaultValue: error })}</p>}
  </section>;
}

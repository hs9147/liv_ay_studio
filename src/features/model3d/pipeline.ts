import JSZip from "jszip";
import { model3dApi, type Model3DJob } from "./api";
import { RENDER_NAMES, RENDER_PROFILE, type RenderName } from "./profile";

export async function renderAndUpload(job: Model3DJob, options: {
  signal?: AbortSignal;
  onProgress?: (name: RenderName, index: number) => void;
  onPreview?: (views: Record<RenderName, Blob>) => void;
} = {}): Promise<Model3DJob> {
  if (job.renderer !== "client" || job.render_version !== RENDER_PROFILE) throw new Error("MODEL3D_RENDER_PROFILE_MISMATCH");
  if (job.status !== "awaiting_client_render" || !job.source_current || !job.model_sha256) {
    throw new Error("MODEL3D_NOT_READY");
  }
  const data = await model3dApi.model(job.job_id, options.signal);
  const { renderCharacterViews } = await import("./render");
  const views = await renderCharacterViews(data, job.model_sha256, options);
  options.signal?.throwIfAborted();
  options.onPreview?.(views);
  const zip = new JSZip();
  for (const name of RENDER_NAMES) zip.file(`${name}.png`, views[name]);
  const blob = await zip.generateAsync({ type: "blob", compression: "STORE" });
  options.signal?.throwIfAborted();
  return model3dApi.upload(job, blob, options.signal);
}

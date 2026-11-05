// 기존 콘텐츠/캐릭터 ID를 사용한다. Studio 노드 ID를 콘텐츠 ID로 간주하지 않는다.
import { auth } from "../../shared/firebase";
import { ApiError, throwFromResponse } from "../../shared/api/client";
import type { RenderName } from "./profile";

export interface Model3DJob {
  job_id: string;
  content_id: string;
  character_id: string;
  status: string;
  renderer?: string;
  render_version?: string;
  model_sha256?: string;
  source_current: boolean;
  error_code?: string;
  renders?: Partial<Record<RenderName, string>>;
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const base = import.meta.env.VITE_MEDIA_API_URL;
  if (!base) throw new Error("MODEL3D_API_NOT_CONFIGURED");
  const user = auth.currentUser;
  if (!user) throw new ApiError("AUTH_REQUIRED", 401);
  const token = await user.getIdToken();
  const id = crypto.randomUUID().replaceAll("-", "");
  const response = await fetch(`${base.replace(/\/$/, "")}/api/v1/model3d${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "X-Request-Id": id, ...init.headers },
  });
  if (!response.ok) await throwFromResponse(response, id);
  return response;
}

function jobPath(id: string): string {
  if (!/^[a-f0-9]{64}$/.test(id)) throw new Error("MODEL3D_NOT_FOUND");
  return `/jobs/${id}`;
}

export const model3dApi = {
  async create(contentId: string, characterId: string, seed: number, signal?: AbortSignal): Promise<Model3DJob> {
    return (await request("/characters", { method: "POST", signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content_id: contentId, character_id: characterId, resolution: 1024, seed }),
    })).json();
  },
  async get(id: string, signal?: AbortSignal): Promise<Model3DJob> {
    return (await request(jobPath(id), { signal })).json();
  },
  async advance(id: string, signal?: AbortSignal): Promise<Model3DJob> {
    return (await request(`${jobPath(id)}/advance`, { method: "POST", signal })).json();
  },
  async model(id: string, signal?: AbortSignal): Promise<ArrayBuffer> {
    return (await request(`${jobPath(id)}/model`, { signal })).arrayBuffer();
  },
  async upload(job: Model3DJob, zip: Blob, signal?: AbortSignal): Promise<Model3DJob> {
    const params = new URLSearchParams({ model_sha256: job.model_sha256 ?? "", profile: job.render_version ?? "" });
    return (await request(`${jobPath(job.job_id)}/renders?${params}`, {
      method: "PUT", signal, headers: { "Content-Type": "application/zip" }, body: zip,
    })).json();
  },
  async apply(id: string, frontView: string): Promise<void> {
    await request(`${jobPath(id)}/apply`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ front_view: frontView }) });
  },
};

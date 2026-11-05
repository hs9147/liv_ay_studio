import { afterEach, describe, expect, it, vi } from "vitest";
import { model3dApi } from "./api";
import { renderAndUpload } from "./pipeline";
import { RENDER_NAMES, RENDER_PROFILE } from "./profile";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: { getIdToken: async () => "test-token" } } }));
vi.mock("./render", () => ({ renderCharacterViews: vi.fn() }));

const job = { job_id: "a".repeat(64), content_id: "book", character_id: "hero", renderer: "client",
  render_version: RENDER_PROFILE, model_sha256: "b".repeat(64), source_current: true, status: "awaiting_client_render" };

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("model3d media API", () => {
  it("does not request any server without an explicit media URL", async () => {
    vi.stubEnv("VITE_MEDIA_API_URL", "");
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    await expect(model3dApi.get(job.job_id)).rejects.toThrow("MODEL3D_API_NOT_CONFIGURED");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("uses the media base, auth and binary MIME; never puts tokens in a query", async () => {
    vi.stubEnv("VITE_MEDIA_API_URL", "https://media.example");
    const fetcher = vi.fn(async () => new Response(JSON.stringify(job), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    await model3dApi.upload(job, new Blob(["zip"]));
    const [url, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("https://media.example/api/v1/model3d/jobs/");
    expect(url).toContain(`profile=${RENDER_PROFILE}`);
    expect(url).not.toContain("test-token");
    expect(options.headers).toMatchObject({ Authorization: "Bearer test-token", "Content-Type": "application/zip" });
  });
  it("preserves structured server errors", async () => {
    vi.stubEnv("VITE_MEDIA_API_URL", "/media");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail: { code: "ACCESS_DENIED" } }), { status: 403 })));
    await expect(model3dApi.get(job.job_id)).rejects.toMatchObject({ code: "ACCESS_DENIED", status: 403 });
  });
});

describe("client render pipeline", () => {
  it.each([
    { ...job, renderer: "blender" }, { ...job, render_version: "old" },
  ])("rejects incompatible profiles before fetching GLB", async (invalid) => {
    const model = vi.spyOn(model3dApi, "model");
    await expect(renderAndUpload(invalid)).rejects.toThrow("MODEL3D_RENDER_PROFILE_MISMATCH");
    expect(model).not.toHaveBeenCalled();
  });
  it("does not render stale or incomplete jobs", async () => {
    await expect(renderAndUpload({ ...job, source_current: false })).rejects.toThrow("MODEL3D_NOT_READY");
    await expect(renderAndUpload({ ...job, status: "generating" })).rejects.toThrow("MODEL3D_NOT_READY");
  });
  it("does not upload after renderer failure or cancellation", async () => {
    const { renderCharacterViews } = await import("./render");
    vi.spyOn(model3dApi, "model").mockResolvedValue(new ArrayBuffer(32));
    const upload = vi.spyOn(model3dApi, "upload");
    vi.mocked(renderCharacterViews).mockRejectedValueOnce(new Error("MODEL3D_TAB_HIDDEN"));
    await expect(renderAndUpload(job)).rejects.toThrow("MODEL3D_TAB_HIDDEN");
    expect(upload).not.toHaveBeenCalled();
    const controller = new AbortController();
    vi.mocked(renderCharacterViews).mockImplementationOnce(async () => {
      controller.abort();
      return Object.fromEntries(RENDER_NAMES.map((name) => [name, new Blob()])) as Record<typeof RENDER_NAMES[number], Blob>;
    });
    await expect(renderAndUpload(job, { signal: controller.signal })).rejects.toThrow();
    expect(upload).not.toHaveBeenCalled();
  });
});

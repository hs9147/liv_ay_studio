import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, api } from "./client";

vi.mock("../firebase", () => ({
  auth: { currentUser: { getIdToken: async () => "test-token" } },
}));

function mockFetch(status: number, body: unknown) {
  const res = {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
  vi.stubGlobal("fetch", vi.fn(async () => res));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("api client", () => {
  it("returns parsed body on success", async () => {
    mockFetch(200, [{ project_id: "prj_1" }]);
    const data = await api<{ project_id: string }[]>("/api/v1/studio/projects");
    expect(data[0].project_id).toBe("prj_1");
  });

  it("normalizes structured 403 detail into ApiError", async () => {
    mockFetch(403, { detail: { code: "STUDIO_PRO_REQUIRED", params: {} } });
    const err = (await api("/api/v1/studio/projects").catch((e) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe("STUDIO_PRO_REQUIRED");
    expect(err.status).toBe(403);
  });

  it("falls back to HTTP_ERROR for non-structured errors", async () => {
    mockFetch(500, { detail: "internal" });
    const err = (await api("/x").catch((e) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe("HTTP_ERROR");
    expect(err.status).toBe(500);
  });

  it("sends bearer token from the signed-in user", async () => {
    mockFetch(200, {});
    await api("/x");
    const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(call[1].headers.Authorization).toBe("Bearer test-token");
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../api/client";
import { reportClientError, resetReportCounter } from "./reportError";

const currentUser = { getIdToken: async () => "test-token" };
vi.mock("../firebase", () => ({
  auth: { get currentUser() { return currentUser; } },
}));

function mockFetch(status = 202) {
  const fetchMock = vi.fn(
    async (url: string, init?: RequestInit) =>
      ({ ok: status < 400, status, url, method: init?.method, json: async () => ({ accepted: true }) }) as unknown as Response,
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const bodyOf = (fetchMock: ReturnType<typeof mockFetch>) =>
  JSON.parse(fetchMock.mock.calls[0][1]!.body as string);

beforeEach(() => resetReportCounter());
afterEach(() => vi.unstubAllGlobals());

describe("client error reporting", () => {
  it("posts the message and the page it happened on", async () => {
    const fetchMock = mockFetch();
    await reportClientError(new Error("kaboom"), { path: "/nodes/n1" });
    expect(fetchMock).toHaveBeenCalledOnce();
    const body = bodyOf(fetchMock);
    expect(body.message).toBe("kaboom");
    expect(body.path).toBe("/nodes/n1");
    expect(body.stack).toContain("kaboom");
  });

  it("carries the request id of a failed API call, so the server log can be found", async () => {
    const fetchMock = mockFetch();
    await reportClientError(new ApiError("STUDIO_NODE_CONFLICT", 409, {}, "req-42"));
    const body = bodyOf(fetchMock);
    expect(body.code).toBe("STUDIO_NODE_CONFLICT");
    expect(body.request_id).toBe("req-42");
    expect(body.message).toContain("409");
  });

  it("clips oversized payloads to what the server accepts", async () => {
    const fetchMock = mockFetch();
    await reportClientError(new Error("x".repeat(900)));
    expect(bodyOf(fetchMock).message).toHaveLength(500);
  });

  it("never throws, whatever the network does", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    await expect(reportClientError(new Error("kaboom"))).resolves.toBeUndefined();
  });

  it("stops after a cap, so a render loop cannot flood the log", async () => {
    const fetchMock = mockFetch();
    for (let i = 0; i < 25; i++) await reportClientError(new Error(`e${i}`));
    expect(fetchMock).toHaveBeenCalledTimes(20);
  });

  it("reports non-Error throws too", async () => {
    const fetchMock = mockFetch();
    await reportClientError("just a string");
    expect(bodyOf(fetchMock).message).toBe("just a string");
  });
});
